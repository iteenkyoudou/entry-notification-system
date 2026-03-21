// Cloudflare Workers + D1 + Resend (メール送信)
// より簡単にメール送信するためResendを使用（無料枠: 月3,000通）

export default {
  async fetch(request, env) {
    const corsHeaders = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    };

    // CORS preflight
    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders });
    }

    const url = new URL(request.url);
    const path = url.pathname;

    try {
      // ルーティング
      // 教室登録
      if (path === '/auth/signup' && request.method === 'POST') {
        return await signup(request, env, corsHeaders);
      }

      // ログイン
      if (path === '/auth/login' && request.method === 'POST') {
        return await login(request, env, corsHeaders);
      }

      // パスワード変更
      if (path === '/auth/change-password' && request.method === 'POST') {
        return await changePassword(request, env, corsHeaders);
      }

      if (path === '/students' && request.method === 'GET') {
        return await getStudents(request, env, corsHeaders);
      }

      if (path === '/students' && request.method === 'POST') {
        return await createStudent(request, env, corsHeaders);
      }

      if (path.startsWith('/students/') && request.method === 'PUT') {
        const id = path.split('/')[2];
        return await updateStudent(request, id, env, corsHeaders);
      }

      if (path.startsWith('/students/') && request.method === 'DELETE') {
        const id = path.split('/')[2];
        return await deleteStudent(request, id, env, corsHeaders);
      }

      // Stripe決済
      if (path === '/create-checkout-session' && request.method === 'POST') {
        return await createCheckoutSession(request, env, corsHeaders);
      }

      if (path === '/stripe-webhook' && request.method === 'POST') {
        return await handleStripeWebhook(request, env);
      }

      if (path === '/stats' && request.method === 'GET') {
        return await getStats(request, env, corsHeaders);
      }

      if (path === '/entry' && request.method === 'POST') {
        return await recordEntry(request, env, corsHeaders);
      }

      if (path === '/exit' && request.method === 'POST') {
        return await recordExit(request, env, corsHeaders);
      }

      if (path === '/entry-status' && request.method === 'POST') {
        return await checkEntryStatus(request, env, corsHeaders);
      }

      if (path === '/history' && request.method === 'GET') {
        return await getHistory(request, env, corsHeaders, url.searchParams);
      }

      // Stripe Checkout セッション作成
      if (path === '/create-checkout-session' && request.method === 'POST') {
        return await createCheckoutSession(request, env, corsHeaders);
      }

      // Stripe 顧客ポータル
      if (path === '/create-portal-session' && request.method === 'POST') {
        return await createPortalSession(request, env, corsHeaders);
      }

      // Stripe Webhook
      if (path === '/webhook' && request.method === 'POST') {
        return await handleWebhook(request, env, corsHeaders);
      }

      // お問い合わせメール送信
      if (path === '/contact' && request.method === 'POST') {
        return await sendContactEmail(request, env, corsHeaders);
      }

      // メール設定
      if (path === '/email-settings' && request.method === 'GET') {
        return await getEmailSettings(request, env, corsHeaders);
      }

      if (path === '/email-settings' && request.method === 'PUT') {
        return await updateEmailSettings(request, env, corsHeaders);
      }

      // チャイムスケジュール
      if (path === '/chime-schedules' && request.method === 'GET') {
        return await getChimeSchedules(request, env, corsHeaders);
      }

      if (path === '/chime-schedules' && request.method === 'POST') {
        return await createChimeSchedule(request, env, corsHeaders);
      }

      if (path.startsWith('/chime-schedules/') && request.method === 'PUT') {
        const id = path.split('/')[2];
        return await updateChimeSchedule(request, id, env, corsHeaders);
      }

      if (path.startsWith('/chime-schedules/') && request.method === 'DELETE') {
        const id = path.split('/')[2];
        return await deleteChimeSchedule(request, id, env, corsHeaders);
      }

      return new Response('Not Found', { status: 404, headers: corsHeaders });

    } catch (error) {
      return new Response(JSON.stringify({ error: error.message }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }
  }
};

// 生徒一覧を取得
async function getStudents(request, env, corsHeaders) {
  const classroomId = getClassroomIdFromRequest(request);
  if (!classroomId) {
    return new Response(JSON.stringify({ error: '認証が必要です' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  const { results } = await env.DB.prepare(
    'SELECT id, name, name_kana, parent_name, parent_email, student_code, created_at FROM students WHERE classroom_id = ? ORDER BY name_kana'
  ).bind(classroomId).all();

  return new Response(JSON.stringify(results), {
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
}

// 生徒を新規登録
async function createStudent(request, env, corsHeaders) {
  const classroomId = getClassroomIdFromRequest(request);
  if (!classroomId) {
    return new Response(JSON.stringify({ error: '認証が必要です' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  const data = await request.json();
  const { name, name_kana, parent_name, parent_email } = data;

  if (!name || !parent_email) {
    return new Response(JSON.stringify({ error: '生徒名と保護者のメールアドレスは必須です' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  // 教室のプランを取得
  const { results: classroomResults } = await env.DB.prepare(
    'SELECT plan FROM classrooms WHERE id = ?'
  ).bind(classroomId).all();

  if (classroomResults.length === 0) {
    return new Response(JSON.stringify({ error: '教室が見つかりません' }), {
      status: 404,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  const classroom = classroomResults[0];
  const plan = classroom.plan || 'free';

  // フリープランの場合、生徒数制限をチェック
  if (plan === 'free') {
    const { results: studentCount } = await env.DB.prepare(
      'SELECT COUNT(*) as count FROM students WHERE classroom_id = ?'
    ).bind(classroomId).all();

    if (studentCount[0].count >= 5) {
      return new Response(JSON.stringify({
        error: '無料プランでは生徒を5名までしか登録できません',
        limitReached: true,
        plan: 'free',
        currentCount: studentCount[0].count
      }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }
  }

  // 4桁の生徒コードを生成（教室内でユニーク）
  let studentCode;
  let attempts = 0;
  const maxAttempts = 100;

  while (attempts < maxAttempts) {
    // 0001-9999のランダムな4桁コード
    studentCode = String(Math.floor(Math.random() * 9999) + 1).padStart(4, '0');

    // 既に存在するか確認
    const { results } = await env.DB.prepare(
      'SELECT id FROM students WHERE classroom_id = ? AND student_code = ?'
    ).bind(classroomId, studentCode).all();

    if (results.length === 0) {
      break; // ユニークなコードが見つかった
    }

    attempts++;
  }

  if (attempts >= maxAttempts) {
    return new Response(JSON.stringify({ error: '生徒コードの生成に失敗しました' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  await env.DB.prepare(
    'INSERT INTO students (classroom_id, name, name_kana, parent_name, parent_email, student_code) VALUES (?, ?, ?, ?, ?, ?)'
  ).bind(classroomId, name, name_kana, parent_name || null, parent_email, studentCode).run();

  return new Response(JSON.stringify({ success: true, student_code: studentCode }), {
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
}

// 生徒情報を更新
async function updateStudent(request, id, env, corsHeaders) {
  const classroomId = getClassroomIdFromRequest(request);
  if (!classroomId) {
    return new Response(JSON.stringify({ error: '認証が必要です' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  const data = await request.json();
  const { name, name_kana, parent_name, parent_email } = data;

  await env.DB.prepare(
    'UPDATE students SET name = ?, name_kana = ?, parent_name = ?, parent_email = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND classroom_id = ?'
  ).bind(name, name_kana, parent_name || null, parent_email, id, classroomId).run();

  return new Response(JSON.stringify({ success: true }), {
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
}

// 生徒を削除
async function deleteStudent(request, id, env, corsHeaders) {
  const classroomId = getClassroomIdFromRequest(request);
  if (!classroomId) {
    return new Response(JSON.stringify({ error: '認証が必要です' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  // 入室履歴を先に削除（外部キー制約対応）
  await env.DB.prepare('DELETE FROM entry_logs WHERE student_id = ?').bind(id).run();

  // 退室履歴を削除（外部キー制約対応）
  await env.DB.prepare('DELETE FROM exit_logs WHERE student_id = ?').bind(id).run();

  // 生徒を削除
  await env.DB.prepare('DELETE FROM students WHERE id = ? AND classroom_id = ?').bind(id, classroomId).run();

  return new Response(JSON.stringify({ success: true }), {
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
}

// 統計情報を取得
async function getStats(request, env, corsHeaders) {
  const classroomId = getClassroomIdFromRequest(request);
  if (!classroomId) {
    return new Response(JSON.stringify({ error: '認証が必要です' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  // 教室のプランを取得
  const { results: classroomResults } = await env.DB.prepare(
    'SELECT plan FROM classrooms WHERE id = ?'
  ).bind(classroomId).all();

  const plan = classroomResults.length > 0 ? (classroomResults[0].plan || 'free') : 'free';

  // 総生徒数
  const { results: totalResults } = await env.DB.prepare(
    'SELECT COUNT(*) as count FROM students WHERE classroom_id = ?'
  ).bind(classroomId).all();

  // 今日の入室数
  const { results: todayResults } = await env.DB.prepare(
    "SELECT COUNT(*) as count FROM entry_logs INNER JOIN students ON entry_logs.student_id = students.id WHERE students.classroom_id = ? AND DATE(entry_logs.entry_time) = DATE('now')"
  ).bind(classroomId).all();

  return new Response(JSON.stringify({
    total: totalResults[0].count,
    today: todayResults[0].count,
    plan: plan,
    limit: plan === 'free' ? 5 : null
  }), {
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
}

// 入室を記録してメール送信
async function recordEntry(request, env, corsHeaders) {
  const classroomId = getClassroomIdFromRequest(request);
  if (!classroomId) {
    return new Response(JSON.stringify({ error: '認証が必要です' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  const data = await request.json();
  const { student_code } = data;

  if (!student_code) {
    return new Response(JSON.stringify({ error: '生徒コードが必要です' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  // 生徒情報を取得（教室IDとコードで確認）
  const { results } = await env.DB.prepare(
    'SELECT * FROM students WHERE student_code = ? AND classroom_id = ?'
  ).bind(student_code, classroomId).all();

  if (results.length === 0) {
    return new Response(JSON.stringify({ error: '生徒が見つかりません' }), {
      status: 404,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  const student = results[0];

  // 教室情報を取得（メール設定含む）
  const { results: classroomResults } = await env.DB.prepare(
    'SELECT name, plan, sender_name, entry_email_subject, entry_email_body, exit_email_subject, exit_email_body FROM classrooms WHERE id = ?'
  ).bind(classroomId).all();

  const classroom = classroomResults.length > 0 ? classroomResults[0] : {};
  const plan = classroom.plan || 'free';
  const classroomName = classroom.name || '教室';

  if (plan === 'free') {
    // 無料プランの場合、6人目以降の生徒は入室できない
    const { results: allStudents } = await env.DB.prepare(
      'SELECT id FROM students WHERE classroom_id = ? ORDER BY created_at ASC'
    ).bind(classroomId).all();

    const studentPosition = allStudents.findIndex(s => s.id === student.id) + 1;

    if (studentPosition > 5) {
      return new Response(JSON.stringify({
        error: '無料プランでは5名までしか入室できません。有料プラン（月額1,300円）にアップグレードしてください。',
        limitReached: true
      }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }
  }

  // 今日既に入室済みかチェック
  const { results: todayEntries } = await env.DB.prepare(
    "SELECT * FROM entry_logs WHERE student_id = ? AND DATE(entry_time) = DATE('now')"
  ).bind(student.id).all();

  if (todayEntries.length > 0) {
    // 既に入室済み
    const firstEntry = todayEntries[0];
    return new Response(JSON.stringify({
      success: false,
      alreadyEntered: true,
      message: '今日は既に入室済みです',
      entryTime: firstEntry.entry_time,
      student: {
        name: student.name,
        parent_name: student.parent_name
      }
    }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  // 入室ログを記録
  await env.DB.prepare(
    'INSERT INTO entry_logs (student_id) VALUES (?)'
  ).bind(student.id).run();

  // メール送信（失敗しても入室記録は成功とする）
  let emailSent = false;
  try {
    if (env.RESEND_API_KEY && env.FROM_EMAIL) {
      const emailSettings = {
        sender_name: classroom.sender_name,
        entry_email_subject: classroom.entry_email_subject,
        entry_email_body: classroom.entry_email_body
      };
      await sendEntryEmail(env, student, classroomName, emailSettings);
      emailSent = true;
    }
  } catch (e) {
    console.error('入室メール送信エラー:', e.message);
  }

  return new Response(JSON.stringify({
    success: true,
    emailSent,
    student: {
      name: student.name,
      parent_name: student.parent_name
    }
  }), {
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
}

// 退室を記録してメール送信
async function recordExit(request, env, corsHeaders) {
  const classroomId = getClassroomIdFromRequest(request);
  if (!classroomId) {
    return new Response(JSON.stringify({ error: '認証が必要です' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  const data = await request.json();
  const { student_code } = data;

  if (!student_code) {
    return new Response(JSON.stringify({ error: '生徒コードが必要です' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  // 生徒情報を取得（教室IDとコードで確認）
  const { results } = await env.DB.prepare(
    'SELECT * FROM students WHERE student_code = ? AND classroom_id = ?'
  ).bind(student_code, classroomId).all();

  if (results.length === 0) {
    return new Response(JSON.stringify({ error: '生徒が見つかりません' }), {
      status: 404,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  const student = results[0];

  // 教室情報を取得（メール設定含む）
  const { results: classroomResults } = await env.DB.prepare(
    'SELECT name, plan, sender_name, entry_email_subject, entry_email_body, exit_email_subject, exit_email_body FROM classrooms WHERE id = ?'
  ).bind(classroomId).all();

  const classroom = classroomResults.length > 0 ? classroomResults[0] : {};
  const plan = classroom.plan || 'free';
  const classroomName = classroom.name || '教室';

  if (plan === 'free') {
    // 無料プランの場合、6人目以降の生徒は退室できない
    const { results: allStudents } = await env.DB.prepare(
      'SELECT id FROM students WHERE classroom_id = ? ORDER BY created_at ASC'
    ).bind(classroomId).all();

    const studentPosition = allStudents.findIndex(s => s.id === student.id) + 1;

    if (studentPosition > 5) {
      return new Response(JSON.stringify({
        error: '無料プランでは5名までしか利用できません。有料プラン（月額1,300円）にアップグレードしてください。',
        limitReached: true
      }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }
  }

  // 今日既に退室済みかチェック
  const { results: todayExits } = await env.DB.prepare(
    "SELECT * FROM exit_logs WHERE student_id = ? AND DATE(exit_time) = DATE('now')"
  ).bind(student.id).all();

  if (todayExits.length > 0) {
    // 既に退室済み
    const firstExit = todayExits[0];
    return new Response(JSON.stringify({
      success: false,
      alreadyExited: true,
      message: '今日は既に退室済みです',
      exitTime: firstExit.exit_time,
      student: {
        name: student.name,
        parent_name: student.parent_name
      }
    }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  // 退室ログを記録
  await env.DB.prepare(
    'INSERT INTO exit_logs (student_id) VALUES (?)'
  ).bind(student.id).run();

  // メール送信（失敗しても退室記録は成功とする）
  let emailSent = false;
  try {
    if (env.RESEND_API_KEY && env.FROM_EMAIL) {
      const emailSettings = {
        sender_name: classroom.sender_name,
        exit_email_subject: classroom.exit_email_subject,
        exit_email_body: classroom.exit_email_body
      };
      await sendExitEmail(env, student, classroomName, emailSettings);
      emailSent = true;
    }
  } catch (e) {
    console.error('退室メール送信エラー:', e.message);
  }

  return new Response(JSON.stringify({
    success: true,
    emailSent,
    student: {
      name: student.name,
      parent_name: student.parent_name
    }
  }), {
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
}

// 入退室状態を確認
async function checkEntryStatus(request, env, corsHeaders) {
  const classroomId = getClassroomIdFromRequest(request);
  if (!classroomId) {
    return new Response(JSON.stringify({ error: '認証が必要です' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  const data = await request.json();
  const { student_code } = data;

  if (!student_code) {
    return new Response(JSON.stringify({ error: '生徒コードが必要です' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  // 生徒情報を取得
  const { results } = await env.DB.prepare(
    'SELECT * FROM students WHERE student_code = ? AND classroom_id = ?'
  ).bind(student_code, classroomId).all();

  if (results.length === 0) {
    return new Response(JSON.stringify({ error: '生徒が見つかりません' }), {
      status: 404,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  const student = results[0];

  // 今日の入室記録を確認
  const { results: todayEntries } = await env.DB.prepare(
    "SELECT * FROM entry_logs WHERE student_id = ? AND DATE(entry_time) = DATE('now') ORDER BY entry_time DESC LIMIT 1"
  ).bind(student.id).all();

  // 今日の退室記録を確認
  const { results: todayExits } = await env.DB.prepare(
    "SELECT * FROM exit_logs WHERE student_id = ? AND DATE(exit_time) = DATE('now') ORDER BY exit_time DESC LIMIT 1"
  ).bind(student.id).all();

  // 状態判定
  let status = 'not_entered'; // 未入室

  if (todayEntries.length > 0 && todayExits.length === 0) {
    // 入室済み、未退室
    status = 'entered';
  } else if (todayEntries.length > 0 && todayExits.length > 0) {
    // 入室も退室もある場合は、最後のタイムスタンプで判定
    const lastEntry = new Date(todayEntries[0].entry_time);
    const lastExit = new Date(todayExits[0].exit_time);

    if (lastEntry > lastExit) {
      status = 'entered';
    } else {
      status = 'exited';
    }
  } else if (todayExits.length > 0) {
    // 退室のみ（通常はありえない）
    status = 'exited';
  }

  return new Response(JSON.stringify({
    status: status,
    student: {
      name: student.name,
      parent_name: student.parent_name
    }
  }), {
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
}

// 入室履歴を取得（過去2年分）
async function getHistory(request, env, corsHeaders, searchParams) {
  const classroomId = getClassroomIdFromRequest(request);
  if (!classroomId) {
    return new Response(JSON.stringify({ error: '認証が必要です' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  const studentId = searchParams.get('student_id');
  const startDate = searchParams.get('start_date');
  const endDate = searchParams.get('end_date');

  // 2年前の日付を計算
  const twoYearsAgo = new Date();
  twoYearsAgo.setFullYear(twoYearsAgo.getFullYear() - 2);
  const twoYearsAgoStr = twoYearsAgo.toISOString().split('T')[0];

  let query = `
    SELECT
      entry_logs.id,
      entry_logs.student_id,
      entry_logs.entry_time,
      students.name,
      students.name_kana,
      students.parent_name
    FROM entry_logs
    INNER JOIN students ON entry_logs.student_id = students.id
    WHERE students.classroom_id = ? AND DATE(entry_logs.entry_time) >= DATE(?)
  `;

  const params = [classroomId, twoYearsAgoStr];

  // 生徒IDでフィルター
  if (studentId) {
    query += ' AND entry_logs.student_id = ?';
    params.push(studentId);
  }

  // 日付範囲でフィルター
  if (startDate) {
    query += ' AND DATE(entry_logs.entry_time) >= DATE(?)';
    params.push(startDate);
  }
  if (endDate) {
    query += ' AND DATE(entry_logs.entry_time) <= DATE(?)';
    params.push(endDate);
  }

  query += ' ORDER BY entry_logs.entry_time DESC LIMIT 1000';

  const { results } = await env.DB.prepare(query).bind(...params).all();

  return new Response(JSON.stringify(results), {
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
}

// メール設定を取得
async function getEmailSettings(request, env, corsHeaders) {
  const classroomId = getClassroomIdFromRequest(request);
  if (!classroomId) {
    return new Response(JSON.stringify({ error: '認証が必要です' }), {
      status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  const { results } = await env.DB.prepare(
    'SELECT sender_name, entry_email_subject, entry_email_body, exit_email_subject, exit_email_body, name FROM classrooms WHERE id = ?'
  ).bind(classroomId).all();

  const row = results[0] || {};
  return new Response(JSON.stringify({
    sender_name: row.sender_name || '',
    entry_email_subject: row.entry_email_subject || '',
    entry_email_body: row.entry_email_body || '',
    exit_email_subject: row.exit_email_subject || '',
    exit_email_body: row.exit_email_body || '',
    classroom_name: row.name || ''
  }), {
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
}

// メール設定を更新
async function updateEmailSettings(request, env, corsHeaders) {
  const classroomId = getClassroomIdFromRequest(request);
  if (!classroomId) {
    return new Response(JSON.stringify({ error: '認証が必要です' }), {
      status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  const data = await request.json();
  await env.DB.prepare(
    'UPDATE classrooms SET sender_name = ?, entry_email_subject = ?, entry_email_body = ?, exit_email_subject = ?, exit_email_body = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?'
  ).bind(
    data.sender_name || null,
    data.entry_email_subject || null,
    data.entry_email_body || null,
    data.exit_email_subject || null,
    data.exit_email_body || null,
    classroomId
  ).run();

  return new Response(JSON.stringify({ success: true }), {
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
}

// テンプレートの変数を置換
function applyTemplate(template, vars) {
  return template
    .replace(/\{student_name\}/g, vars.student_name || '')
    .replace(/\{parent_name\}/g, vars.parent_name || '')
    .replace(/\{classroom_name\}/g, vars.classroom_name || '')
    .replace(/\{time\}/g, vars.time || '');
}

// Resendで入室メール送信
async function sendEntryEmail(env, student, classroomName, emailSettings) {
  const timestamp = new Date();
  const formattedTime = timestamp.toLocaleString('ja-JP', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });

  const vars = {
    student_name: student.name,
    parent_name: student.parent_name || '保護者',
    classroom_name: classroomName,
    time: formattedTime
  };

  const senderName = emailSettings.sender_name || classroomName;
  const subject = emailSettings.entry_email_subject
    ? applyTemplate(emailSettings.entry_email_subject, vars)
    : `【入室通知】${student.name}さんが${classroomName}に入室しました`;
  const body = emailSettings.entry_email_body
    ? applyTemplate(emailSettings.entry_email_body, vars)
    : `${student.parent_name || '保護者'} 様\n\nお子様の ${student.name} さんが「${classroomName}」に入室しました。\n\n入室時刻: ${formattedTime}\n\n※このメールは「${classroomName}」の入室通知システムから自動送信されています。\n\n---\n入室通知システム「今着いた。」`;

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      from: `${senderName} <${env.FROM_EMAIL}>`,
      to: [student.parent_email],
      subject: subject,
      text: body
    })
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error('メール送信に失敗しました: ' + error);
  }
}

// Resendで退室メール送信
async function sendExitEmail(env, student, classroomName, emailSettings) {
  const timestamp = new Date();
  const formattedTime = timestamp.toLocaleString('ja-JP', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });

  const vars = {
    student_name: student.name,
    parent_name: student.parent_name || '保護者',
    classroom_name: classroomName,
    time: formattedTime
  };

  const senderName = emailSettings.sender_name || classroomName;
  const subject = emailSettings.exit_email_subject
    ? applyTemplate(emailSettings.exit_email_subject, vars)
    : `【退室通知】${student.name}さんが${classroomName}から退室しました`;
  const body = emailSettings.exit_email_body
    ? applyTemplate(emailSettings.exit_email_body, vars)
    : `${student.parent_name || '保護者'} 様\n\nお子様の ${student.name} さんが「${classroomName}」から退室しました。\n\n退室時刻: ${formattedTime}\n\n※このメールは「${classroomName}」の入室通知システムから自動送信されています。\n\n---\n入室通知システム「今着いた。」`;

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      from: `${senderName} <${env.FROM_EMAIL}>`,
      to: [student.parent_email],
      subject: subject,
      text: body
    })
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error('メール送信に失敗しました: ' + error);
  }
}

// ========== 認証関連の関数 ==========

// パスワードハッシュ化（簡易版 - 本番環境ではbcryptなどを推奨）
async function hashPassword(password) {
  const encoder = new TextEncoder();
  const data = encoder.encode(password);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hash))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

// パスワード検証
async function verifyPassword(password, hash) {
  const passwordHash = await hashPassword(password);
  return passwordHash === hash;
}

// JWTトークン生成（簡易版）
async function generateToken(classroomId) {
  const payload = {
    classroomId,
    exp: Date.now() + (365 * 24 * 60 * 60 * 1000) // 1年間有効
  };
  return btoa(JSON.stringify(payload));
}

// トークン検証
function verifyToken(token) {
  try {
    const payload = JSON.parse(atob(token));
    if (payload.exp < Date.now()) {
      return null; // 期限切れ
    }
    return payload.classroomId;
  } catch {
    return null;
  }
}

// リクエストから教室IDを取得
function getClassroomIdFromRequest(request) {
  const authHeader = request.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.substring(7);
  return verifyToken(token);
}

// 教室登録
async function signup(request, env, corsHeaders) {
  const data = await request.json();
  const { name, email, password } = data;

  if (!name || !email || !password) {
    return new Response(JSON.stringify({ error: '教室名、メール、パスワードは必須です' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  // メールアドレスの重複チェック
  const { results } = await env.DB.prepare(
    'SELECT id FROM classrooms WHERE email = ?'
  ).bind(email).all();

  if (results.length > 0) {
    return new Response(JSON.stringify({ error: 'このメールアドレスは既に登録されています' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  // パスワードハッシュ化
  const passwordHash = await hashPassword(password);

  // 教室を登録
  const result = await env.DB.prepare(
    'INSERT INTO classrooms (name, email, password_hash) VALUES (?, ?, ?)'
  ).bind(name, email, passwordHash).run();

  const classroomId = result.meta.last_row_id;
  const token = await generateToken(classroomId);

  return new Response(JSON.stringify({
    success: true,
    token,
    classroom: { id: classroomId, name, email }
  }), {
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
}

// ログイン試行回数の設定
const MAX_LOGIN_ATTEMPTS = 5;  // 最大試行回数
const LOCKOUT_DURATION_MINUTES = 15;  // ロック時間（分）

// ログイン試行回数をチェック
async function checkLoginAttempts(email, env) {
  const { results } = await env.DB.prepare(
    'SELECT attempt_count, locked_until FROM login_attempts WHERE email = ?'
  ).bind(email).all();

  if (results.length === 0) {
    return { isLocked: false, attemptsRemaining: MAX_LOGIN_ATTEMPTS };
  }

  const record = results[0];

  // ロック中かチェック
  if (record.locked_until) {
    const lockedUntil = new Date(record.locked_until);
    if (lockedUntil > new Date()) {
      const remainingMinutes = Math.ceil((lockedUntil - new Date()) / (1000 * 60));
      return { isLocked: true, remainingMinutes };
    }
  }

  return {
    isLocked: false,
    attemptsRemaining: MAX_LOGIN_ATTEMPTS - record.attempt_count
  };
}

// ログイン失敗を記録
async function recordLoginFailure(email, env) {
  const { results } = await env.DB.prepare(
    'SELECT id, attempt_count FROM login_attempts WHERE email = ?'
  ).bind(email).all();

  const now = new Date().toISOString();

  if (results.length === 0) {
    // 新規レコード作成
    await env.DB.prepare(
      'INSERT INTO login_attempts (email, attempt_count, last_attempt) VALUES (?, 1, ?)'
    ).bind(email, now).run();
  } else {
    const newCount = results[0].attempt_count + 1;
    let lockedUntil = null;

    // 最大試行回数に達したらロック
    if (newCount >= MAX_LOGIN_ATTEMPTS) {
      const lockTime = new Date();
      lockTime.setMinutes(lockTime.getMinutes() + LOCKOUT_DURATION_MINUTES);
      lockedUntil = lockTime.toISOString();
    }

    await env.DB.prepare(
      'UPDATE login_attempts SET attempt_count = ?, last_attempt = ?, locked_until = ? WHERE email = ?'
    ).bind(newCount, now, lockedUntil, email).run();
  }
}

// ログイン成功時に試行回数をリセット
async function resetLoginAttempts(email, env) {
  await env.DB.prepare(
    'DELETE FROM login_attempts WHERE email = ?'
  ).bind(email).run();
}

// ログイン
async function login(request, env, corsHeaders) {
  const data = await request.json();
  const { email, password } = data;

  if (!email || !password) {
    return new Response(JSON.stringify({ error: 'メールとパスワードは必須です' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  // ログイン試行回数をチェック
  const attemptStatus = await checkLoginAttempts(email, env);
  if (attemptStatus.isLocked) {
    return new Response(JSON.stringify({
      error: `アカウントがロックされています。${attemptStatus.remainingMinutes}分後に再試行してください。`
    }), {
      status: 429,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  // 教室を検索
  const { results } = await env.DB.prepare(
    'SELECT id, name, email, password_hash FROM classrooms WHERE email = ?'
  ).bind(email).all();

  if (results.length === 0) {
    // 失敗を記録
    await recordLoginFailure(email, env);
    return new Response(JSON.stringify({ error: 'メールアドレスまたはパスワードが正しくありません' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  const classroom = results[0];

  // パスワード検証
  const isValid = await verifyPassword(password, classroom.password_hash);
  if (!isValid) {
    // 失敗を記録
    await recordLoginFailure(email, env);
    return new Response(JSON.stringify({ error: 'メールアドレスまたはパスワードが正しくありません' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  // ログイン成功: 試行回数をリセット
  await resetLoginAttempts(email, env);

  // トークン生成
  const token = await generateToken(classroom.id);

  return new Response(JSON.stringify({
    success: true,
    token,
    classroom: { id: classroom.id, name: classroom.name, email: classroom.email }
  }), {
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
}

// パスワード変更
async function changePassword(request, env, corsHeaders) {
  // 認証チェック
  const classroomId = getClassroomIdFromRequest(request);
  if (!classroomId) {
    return new Response(JSON.stringify({ error: '認証が必要です' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  const data = await request.json();
  const { currentPassword, newPassword } = data;

  if (!currentPassword || !newPassword) {
    return new Response(JSON.stringify({ error: '現在のパスワードと新しいパスワードは必須です' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  if (newPassword.length < 6) {
    return new Response(JSON.stringify({ error: 'パスワードは6文字以上で入力してください' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  // 教室情報を取得
  const { results } = await env.DB.prepare(
    'SELECT id, name, email, password_hash FROM classrooms WHERE id = ?'
  ).bind(classroomId).all();

  if (results.length === 0) {
    return new Response(JSON.stringify({ error: '教室が見つかりません' }), {
      status: 404,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  const classroom = results[0];

  // 現在のパスワードを検証
  const isValid = await verifyPassword(currentPassword, classroom.password_hash);
  if (!isValid) {
    return new Response(JSON.stringify({ error: '現在のパスワードが正しくありません' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  // 新しいパスワードをハッシュ化して更新
  const newPasswordHash = await hashPassword(newPassword);
  await env.DB.prepare(
    'UPDATE classrooms SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?'
  ).bind(newPasswordHash, classroomId).run();

  // パスワード変更通知メールを送信
  try {
    const now = new Date();
    const jstTime = new Intl.DateTimeFormat('ja-JP', {
      timeZone: 'Asia/Tokyo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    }).format(now);

    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from: env.FROM_EMAIL,
        to: classroom.email,
        subject: '【今着いた。】パスワードが変更されました',
        html: `
          <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
            <h2 style="color: #333;">パスワード変更のお知らせ</h2>
            <p>${classroom.name} 様</p>
            <p>お客様のアカウントのパスワードが変更されました。</p>
            <p><strong>変更日時:</strong> ${jstTime}</p>
            <hr style="border: none; border-top: 1px solid #eee; margin: 20px 0;">
            <p style="color: #e74c3c;"><strong>この変更に心当たりがない場合</strong></p>
            <p>第三者によってパスワードが変更された可能性があります。すぐにサポートまでご連絡ください。</p>
            <hr style="border: none; border-top: 1px solid #eee; margin: 20px 0;">
            <p style="color: #888; font-size: 12px;">このメールは「今着いた。」入室通知システムから自動送信されています。</p>
          </div>
        `
      })
    });
  } catch (emailError) {
    console.error('パスワード変更通知メール送信エラー:', emailError);
    // メール送信失敗してもパスワード変更は成功とする
  }

  return new Response(JSON.stringify({
    success: true,
    message: 'パスワードが変更されました'
  }), {
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
}

// Stripeチェックアウトセッションを作成
async function createCheckoutSession(request, env, corsHeaders) {
  const classroomId = getClassroomIdFromRequest(request);
  if (!classroomId) {
    return new Response(JSON.stringify({ error: '認証が必要です' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  try {
    const { results } = await env.DB.prepare(
      'SELECT id, email, name FROM classrooms WHERE id = ?'
    ).bind(classroomId).all();

    if (results.length === 0) {
      return new Response(JSON.stringify({ error: '教室が見つかりません' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    const classroom = results[0];

    // Stripe Checkout Sessionを作成
    const stripeData = {
      'mode': 'subscription',
      'customer_email': classroom.email,
      'client_reference_id': classroom.id.toString(),
      'line_items[0][price]': env.STRIPE_PRICE_ID,
      'line_items[0][quantity]': '1',
      'success_url': `${env.FRONTEND_URL || 'https://entry-notification.pages.dev'}/admin.html?payment=success`,
      'cancel_url': `${env.FRONTEND_URL || 'https://entry-notification.pages.dev'}/admin.html?payment=canceled`,
      'metadata[classroom_id]': classroom.id.toString(),
      'metadata[classroom_name]': classroom.name
    };

    const stripeResponse = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${env.STRIPE_SECRET_KEY}`,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: new URLSearchParams(stripeData)
    });

    if (!stripeResponse.ok) {
      const error = await stripeResponse.text();
      console.error('Stripe APIエラー:', error);
      console.error('ステータスコード:', stripeResponse.status);
      throw new Error(`決済セッションの作成に失敗しました: ${error}`);
    }

    const session = await stripeResponse.json();

    return new Response(JSON.stringify({ url: session.url }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  } catch (error) {
    console.error('チェックアウトセッション作成エラー:', error);
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
}

// Stripeカスタマーポータルセッション作成
async function createPortalSession(request, env, corsHeaders) {
  try {
    const classroomId = getClassroomIdFromRequest(request);
    if (!classroomId) {
      return new Response(JSON.stringify({ error: '認証が必要です' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    // 教室情報を取得
    const { results: classrooms } = await env.DB.prepare(
      'SELECT * FROM classrooms WHERE id = ?'
    ).bind(classroomId).all();

    if (classrooms.length === 0) {
      throw new Error('教室が見つかりません');
    }

    const classroom = classrooms[0];

    if (!classroom.stripe_customer_id) {
      return new Response(JSON.stringify({ error: 'サブスクリプションが見つかりません' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    // Stripeカスタマーポータルセッションを作成
    const portalData = {
      'customer': classroom.stripe_customer_id,
      'return_url': `${env.FRONTEND_URL || 'https://entry-notification.pages.dev'}/admin.html`
    };

    const stripeResponse = await fetch('https://api.stripe.com/v1/billing_portal/sessions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${env.STRIPE_SECRET_KEY}`,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: new URLSearchParams(portalData)
    });

    if (!stripeResponse.ok) {
      const error = await stripeResponse.text();
      console.error('Stripe APIエラー:', error);
      throw new Error(`ポータルセッションの作成に失敗しました: ${error}`);
    }

    const session = await stripeResponse.json();

    return new Response(JSON.stringify({ url: session.url }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  } catch (error) {
    console.error('ポータルセッション作成エラー:', error);
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
}

// Stripe Webhookハンドラー
async function handleStripeWebhook(request, env) {
  const body = await request.text();

  let event;
  try {
    event = JSON.parse(body);
  } catch (error) {
    return new Response('Invalid payload', { status: 400 });
  }

  // イベントタイプに応じて処理
  switch (event.type) {
    case 'checkout.session.completed':
      const session = event.data.object;
      const classroomId = parseInt(session.metadata.classroom_id);
      const customerId = session.customer;
      const subscriptionId = session.subscription;

      // 教室のプランを有料に更新
      await env.DB.prepare(`
        UPDATE classrooms
        SET plan = 'paid',
            stripe_customer_id = ?,
            stripe_subscription_id = ?,
            subscription_status = 'active'
        WHERE id = ?
      `).bind(customerId, subscriptionId, classroomId).run();

      console.log(`教室 ${classroomId} のプランを有料に更新しました`);
      break;

    case 'customer.subscription.updated':
    case 'customer.subscription.deleted':
      const subscription = event.data.object;
      const status = subscription.status;
      let plan = 'free';
      if (status === 'active' || status === 'trialing') {
        plan = 'paid';
      }

      await env.DB.prepare(`
        UPDATE classrooms
        SET plan = ?,
            subscription_status = ?
        WHERE stripe_customer_id = ?
      `).bind(plan, status, subscription.customer).run();

      console.log(`サブスクリプションを更新しました: ${status}`);
      break;

    default:
      console.log(`未処理のイベントタイプ: ${event.type}`);
  }

  return new Response(JSON.stringify({ received: true }), {
    headers: { 'Content-Type': 'application/json' }
  });
}

// ========== チャイムスケジュール ==========

// チャイムスケジュール一覧取得
async function getChimeSchedules(request, env, corsHeaders) {
  const classroomId = getClassroomIdFromRequest(request);
  if (!classroomId) {
    return new Response(JSON.stringify({ error: '認証が必要です' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  const { results } = await env.DB.prepare(
    'SELECT * FROM chime_schedules WHERE classroom_id = ? ORDER BY time ASC'
  ).bind(classroomId).all();

  const schedules = results.map(s => ({
    ...s,
    enabled: s.enabled === 1
  }));

  return new Response(JSON.stringify(schedules), {
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
}

// チャイムスケジュール作成
async function createChimeSchedule(request, env, corsHeaders) {
  const classroomId = getClassroomIdFromRequest(request);
  if (!classroomId) {
    return new Response(JSON.stringify({ error: '認証が必要です' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  const body = await request.json();

  // 時刻バリデーション
  const timeRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;
  if (!body.time || !timeRegex.test(body.time)) {
    return new Response(JSON.stringify({ error: '時刻の形式が正しくありません (HH:MM)' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  // 曜日バリデーション
  const validDays = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  if (!body.days) {
    return new Response(JSON.stringify({ error: '曜日を指定してください' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
  const days = body.days.split(',');
  if (days.length === 0 || !days.every(d => validDays.includes(d))) {
    return new Response(JSON.stringify({ error: '曜日の指定が正しくありません' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  // 件数制限（最大50件）
  const { results: countResults } = await env.DB.prepare(
    'SELECT COUNT(*) as count FROM chime_schedules WHERE classroom_id = ?'
  ).bind(classroomId).all();

  if (countResults[0].count >= 50) {
    return new Response(JSON.stringify({ error: 'スケジュールは最大50件まで登録できます' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  const label = (body.label || '').substring(0, 50);
  const enabled = body.enabled !== false ? 1 : 0;

  const result = await env.DB.prepare(
    'INSERT INTO chime_schedules (classroom_id, time, days, label, enabled) VALUES (?, ?, ?, ?, ?)'
  ).bind(classroomId, body.time, body.days, label, enabled).run();

  const { results: created } = await env.DB.prepare(
    'SELECT * FROM chime_schedules WHERE id = ?'
  ).bind(result.meta.last_row_id).all();

  return new Response(JSON.stringify({ ...created[0], enabled: created[0].enabled === 1 }), {
    status: 201,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
}

// チャイムスケジュール更新
async function updateChimeSchedule(request, id, env, corsHeaders) {
  const classroomId = getClassroomIdFromRequest(request);
  if (!classroomId) {
    return new Response(JSON.stringify({ error: '認証が必要です' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  // 所有権チェック
  const { results: existing } = await env.DB.prepare(
    'SELECT * FROM chime_schedules WHERE id = ? AND classroom_id = ?'
  ).bind(id, classroomId).all();

  if (existing.length === 0) {
    return new Response(JSON.stringify({ error: 'スケジュールが見つかりません' }), {
      status: 404,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  const body = await request.json();
  const current = existing[0];

  const time = body.time || current.time;
  const days = body.days || current.days;
  const label = body.label !== undefined ? body.label.substring(0, 50) : current.label;
  const enabled = body.enabled !== undefined ? (body.enabled ? 1 : 0) : current.enabled;

  await env.DB.prepare(
    "UPDATE chime_schedules SET time = ?, days = ?, label = ?, enabled = ?, updated_at = datetime('now') WHERE id = ? AND classroom_id = ?"
  ).bind(time, days, label, enabled, id, classroomId).run();

  const { results: updated } = await env.DB.prepare(
    'SELECT * FROM chime_schedules WHERE id = ?'
  ).bind(id).all();

  return new Response(JSON.stringify({ ...updated[0], enabled: updated[0].enabled === 1 }), {
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
}

// チャイムスケジュール削除
async function deleteChimeSchedule(request, id, env, corsHeaders) {
  const classroomId = getClassroomIdFromRequest(request);
  if (!classroomId) {
    return new Response(JSON.stringify({ error: '認証が必要です' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  const { results: existing } = await env.DB.prepare(
    'SELECT * FROM chime_schedules WHERE id = ? AND classroom_id = ?'
  ).bind(id, classroomId).all();

  if (existing.length === 0) {
    return new Response(JSON.stringify({ error: 'スケジュールが見つかりません' }), {
      status: 404,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  await env.DB.prepare(
    'DELETE FROM chime_schedules WHERE id = ? AND classroom_id = ?'
  ).bind(id, classroomId).run();

  return new Response(JSON.stringify({ success: true }), {
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
}

// お問い合わせメール送信
async function sendContactEmail(request, env, corsHeaders) {
  try {
    const data = await request.json();
    const { subject, message, email, classroomName } = data;

    if (!subject || !message || !email) {
      return new Response(JSON.stringify({ error: '必須項目を入力してください' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    // Resend APIでメール送信
    const emailData = {
      from: env.FROM_EMAIL,
      to: 'takefumitopstair@gmail.com',
      subject: `【お問い合わせ】${subject}`,
      html: `
        <h2>お問い合わせがありました</h2>
        <p><strong>件名:</strong> ${subject}</p>
        <p><strong>教室名:</strong> ${classroomName || '未設定'}</p>
        <p><strong>返信先メールアドレス:</strong> ${email}</p>
        <hr>
        <h3>お問い合わせ内容:</h3>
        <p style="white-space: pre-wrap;">${message}</p>
      `
    };

    const resendResponse = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(emailData)
    });

    if (!resendResponse.ok) {
      const error = await resendResponse.text();
      console.error('Resend APIエラー:', error);
      throw new Error('メール送信に失敗しました');
    }

    return new Response(JSON.stringify({ success: true, message: 'お問い合わせを送信しました' }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  } catch (error) {
    console.error('お問い合わせメール送信エラー:', error);
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
}
