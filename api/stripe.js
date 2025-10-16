// Stripe決済処理

// Stripeチェックアウトセッションを作成
export async function createCheckoutSession(request, env, corsHeaders) {
  const classroomId = getClassroomIdFromRequest(request);
  if (!classroomId) {
    return new Response(JSON.stringify({ error: '認証が必要です' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  try {
    // 教室情報を取得
    const { results } = await env.DB.prepare(
      'SELECT id, email, name, stripe_customer_id FROM classrooms WHERE id = ?'
    ).bind(classroomId).all();

    if (results.length === 0) {
      return new Response(JSON.stringify({ error: '教室が見つかりません' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    const classroom = results[0];

    // Stripe Checkout Sessionを作成
    const stripeResponse = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${env.STRIPE_SECRET_KEY}`,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: new URLSearchParams({
        'mode': 'subscription',
        'customer_email': classroom.email,
        'client_reference_id': classroom.id.toString(),
        'line_items[0][price]': env.STRIPE_PRICE_ID, // Stripeで作成した価格ID
        'line_items[0][quantity]': '1',
        'success_url': `${env.FRONTEND_URL}/admin.html?payment=success`,
        'cancel_url': `${env.FRONTEND_URL}/admin.html?payment=canceled`,
        'metadata[classroom_id]': classroom.id.toString(),
        'metadata[classroom_name]': classroom.name
      })
    });

    if (!stripeResponse.ok) {
      const error = await stripeResponse.text();
      console.error('Stripe APIエラー:', error);
      throw new Error('決済セッションの作成に失敗しました');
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
export async function handleWebhook(request, env) {
  const signature = request.headers.get('stripe-signature');
  const body = await request.text();

  // Webhook署名を検証（本番環境では必須）
  // 簡易実装のため、ここでは省略

  let event;
  try {
    event = JSON.parse(body);
  } catch (error) {
    return new Response('Invalid payload', { status: 400 });
  }

  // イベントタイプに応じて処理
  switch (event.type) {
    case 'checkout.session.completed':
      await handleCheckoutCompleted(event.data.object, env);
      break;

    case 'customer.subscription.updated':
    case 'customer.subscription.deleted':
      await handleSubscriptionUpdate(event.data.object, env);
      break;

    default:
      console.log(`未処理のイベントタイプ: ${event.type}`);
  }

  return new Response(JSON.stringify({ received: true }), {
    headers: { 'Content-Type': 'application/json' }
  });
}

// チェックアウト完了時の処理
async function handleCheckoutCompleted(session, env) {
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
}

// サブスクリプション更新時の処理
async function handleSubscriptionUpdate(subscription, env) {
  const customerId = subscription.customer;
  const status = subscription.status;

  // ステータスに応じてプランを更新
  let plan = 'free';
  if (status === 'active' || status === 'trialing') {
    plan = 'paid';
  }

  await env.DB.prepare(`
    UPDATE classrooms
    SET plan = ?,
        subscription_status = ?
    WHERE stripe_customer_id = ?
  `).bind(plan, status, customerId).run();

  console.log(`Stripe顧客 ${customerId} のサブスクリプションを更新しました: ${status}`);
}

// JWT認証ヘルパー（notify.jsから移動）
function getClassroomIdFromRequest(request) {
  const authHeader = request.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }

  const token = authHeader.substring(7);
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;

    const payload = JSON.parse(atob(parts[1]));
    return payload.classroomId;
  } catch (error) {
    return null;
  }
}
