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

      if (path === '/history' && request.method === 'GET') {
        return await getHistory(request, env, corsHeaders, url.searchParams);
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

  if (!name || !name_kana || !parent_email) {
    return new Response(JSON.stringify({ error: '生徒名、ふりがな、保護者のメールアドレスは必須です' }), {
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

  // 3桁の生徒コードを生成（教室内でユニーク）
  let studentCode;
  let attempts = 0;
  const maxAttempts = 100;

  while (attempts < maxAttempts) {
    // 001-999のランダムな3桁コード
    studentCode = String(Math.floor(Math.random() * 999) + 1).padStart(3, '0');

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

  // メール送信
  await sendEmail(env, student);

  return new Response(JSON.stringify({
    success: true,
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

// Resendでメール送信
async function sendEmail(env, student) {
  const timestamp = new Date();
  const formattedTime = timestamp.toLocaleString('ja-JP', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      from: env.FROM_EMAIL,
      to: [student.parent_email],
      subject: `【入室通知】${student.name}さんが入室しました`,
      text: `${student.parent_name || '保護者'} 様

お子様の ${student.name} さんが教室に入室しました。

入室時刻: ${formattedTime}

※このメールは自動送信されています。

---
入室通知システム`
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
    exp: Date.now() + (24 * 60 * 60 * 1000) // 24時間有効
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

  // 教室を検索
  const { results } = await env.DB.prepare(
    'SELECT id, name, email, password_hash FROM classrooms WHERE email = ?'
  ).bind(email).all();

  if (results.length === 0) {
    return new Response(JSON.stringify({ error: 'メールアドレスまたはパスワードが正しくありません' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  const classroom = results[0];

  // パスワード検証
  const isValid = await verifyPassword(password, classroom.password_hash);
  if (!isValid) {
    return new Response(JSON.stringify({ error: 'メールアドレスまたはパスワードが正しくありません' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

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
