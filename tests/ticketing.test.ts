import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import { after, before, test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const type = '10000000-0000-4000-8000-000000000001'
const admin = randomUUID(), checker = randomUUID(), outsider = randomUUID()
const hash = 'a'.repeat(64)
before(async () => {
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema public,auth to anon,authenticated,service_role;
    grant execute on function auth.uid() to anon,authenticated,service_role;`)
  const dir = new URL('../supabase/migrations/', import.meta.url)
  for (const file of (await readdir(dir)).filter(f => f.endsWith('.sql')).sort()) await db.exec(await readFile(new URL(file, dir), 'utf8'))
  await db.query('insert into auth.users values ($1),($2),($3)', [admin, checker, outsider])
  await db.query("insert into edition_staff(user_id,edition_id,role) values($1,'edition-8','admin'),($2,'edition-8','checkin')", [admin, checker])
})
after(() => db.close())
const classic = '10000000-0000-4000-8000-000000000011', vip = '10000000-0000-4000-8000-000000000012'
async function manual(typeId = classic, request = randomUUID(), contact = 'manuel', referralSources: string[] = []) {
  return (await db.query<{ reference: string }>("select reserve_manual_ticket_order('edition-8',$1,1,'Manual Visitor',$2,'+237688123456',$3,$4,$5,$6) reference", [typeId, request + '@example.com', request, hash, contact, referralSources])).rows[0].reference
}
async function asUser<T>(id: string, fn: () => Promise<T>) {
  await db.exec('set role authenticated')
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id])
  try { return await fn() } finally { await db.exec('reset role') }
}
async function reserve(qty = 1, request = randomUUID(), access = hash, referralSources: string[] = []) {
  const result = await db.query<{ reference: string }>("select reserve_ticket_order($1,$2,'Ticket Tester',$3,'+237699123456',$4,$5,true,$6) reference", [type, qty, request + '@example.com', request, access, referralSources])
  return { reference: result.rows[0].reference, request }
}
async function settle(reference: string, amount: number, event = randomUUID(), outcome = 'successful') {
  return (await db.query<{ status: string }>("select settle_test_payment($1,$2,$3,'XAF',$4) status", [reference, event, amount, outcome])).rows[0].status
}
async function cleanupTicketOrder(orderId: string) {
  await db.query('delete from ticket_checkins where ticket_id in (select id from tickets where order_id=$1)', [orderId])
  await db.query('delete from audit_events where entity_id in (select id from tickets where order_id=$1)', [orderId])
  await db.query('delete from tickets where order_id=$1', [orderId])
  await db.query('delete from ticket_order_items where order_id=$1', [orderId])
  await db.query('delete from payment_transactions where order_id=$1', [orderId])
  await db.query('delete from ticket_orders where id=$1', [orderId])
}
test('reservation uses authoritative prices and retries reuse one order', async () => {
  const referralSources = ['facebook', 'influencer_tik_dengue']
  const order = await reserve(2, randomUUID(), hash, referralSources)
  assert.equal((await reserve(2, order.request, hash, referralSources)).reference, order.reference)
  await assert.rejects(reserve(3, order.request), /REQUEST_CONFLICT/)
  await assert.rejects(reserve(2, order.request, 'b'.repeat(64)), /REQUEST_CONFLICT/)
  await assert.rejects(reserve(2, order.request, hash, ['friends']), /REQUEST_CONFLICT/)
  await assert.rejects(reserve(1, randomUUID(), hash, ['unknown']), /INVALID_REFERRAL_SOURCES/)
  const rows = await db.query<{ total_xaf: number; referral_sources: string[] }>('select total_xaf,referral_sources from ticket_orders where reference=$1', [order.reference])
  assert.deepEqual(rows.rows[0], { total_xaf: 2000, referral_sources: referralSources })
  await assert.rejects(settle(order.reference, 1), /AMOUNT_MISMATCH/)
  const event = randomUUID()
  assert.equal(await settle(order.reference, 2000, event), 'paid')
  assert.equal(await settle(order.reference, 2000, event), 'paid')
  assert.equal(await settle(order.reference, 2000), 'paid')
  const tickets = await db.query('select id from tickets where order_id=(select id from ticket_orders where reference=$1)', [order.reference])
  assert.equal(tickets.rows.length, 2)
  await assert.rejects(settle(order.reference, 2000, event, 'failed'), /EVENT_CONFLICT/)
})

test('club-aware orders issue separate secure human-readable tickets and scan from their QR URL', async () => {
  const request = randomUUID()
  const reference = (await db.query<{ reference: string }>(
    "select reserve_manual_ticket_order_v2('edition-8',$1,1,'Barça Supporter',null,'+237688123457',$2,$3,'manuel','{}'::text[],'barca_mboa','printed') reference",
    [classic, request, hash],
  )).rows[0].reference
  const order = (await db.query<{ id: string; supported_club: string; delivery_mode: string }>('select id,supported_club,delivery_mode from ticket_orders where reference=$1', [reference])).rows[0]
  assert.deepEqual(order, { id: order.id, supported_club: 'barca_mboa', delivery_mode: 'printed' })
  await asUser(admin, () => db.query("select confirm_manual_payment('edition-8',$1,1000,'CLUB-RECEIPT')", [reference]))
  const ticket = (await db.query<{ ticket_code: string; qr_token: string; public_reference: string; supported_club: string; delivery_mode: string }>(
    'select ticket_code,qr_token,public_reference,supported_club,delivery_mode from tickets where order_id=$1', [order.id],
  )).rows[0]
  assert.match(ticket.ticket_code, /^CM8-BM-\d{6}$/)
  assert.match(ticket.qr_token, /^[a-f0-9]{64}$/)
  assert.match(ticket.public_reference, /^[a-f0-9]{32}$/)
  assert.equal(ticket.supported_club, 'barca_mboa')
  assert.equal(ticket.delivery_mode, 'printed')
  const qrUrl = `https://classicomboa.com/tickets/my/${ticket.public_reference}?token=${ticket.qr_token}`
  await asUser(checker, async () => {
    const scan = async () => (await db.query<{ result: { result: string } }>("select check_in_ticket('edition-8',$1,'Gate A',false) result", [qrUrl])).rows[0].result.result
    assert.equal(await scan(), 'accepted')
    assert.equal(await scan(), 'already_used')
  })
  await cleanupTicketOrder(order.id)
})

test('authorized admins issue complimentary tickets and other users cannot', async () => {
  await asUser(outsider, () => assert.rejects(db.query("select issue_admin_ticket('edition-8',$1,'Guest One','+237688123458',null,'real_mboa','digital','complimentary')", [classic]), /FORBIDDEN/))
  const result = await asUser(admin, () => db.query<{ issue_admin_ticket: { id: string; ticket_code: string; public_reference: string } }>(
    "select issue_admin_ticket('edition-8',$1,'Guest Two','+237688123459',null,'real_mboa','digital','complimentary')", [classic],
  ))
  const issued = result.rows[0].issue_admin_ticket
  const ticket = (await db.query<{ status: string; price_xaf: number; source: string; ticket_code: string; qr_token: string }>(
    'select status,price_xaf,source,ticket_code,qr_token from tickets where id=$1', [issued.id],
  )).rows[0]
  assert.equal(ticket.status, 'valid')
  assert.equal(ticket.price_xaf, 0)
  assert.equal(ticket.source, 'complimentary')
  assert.match(ticket.ticket_code, /^CM8-RM-\d{6}$/)
  assert.match(ticket.qr_token, /^[a-f0-9]{64}$/)
  const { order_id: orderId } = (await db.query<{ order_id: string }>('select order_id from tickets where id=$1', [issued.id])).rows[0]
  await cleanupTicketOrder(orderId)
})
test('expired reservations release stock and cannot issue tickets', async () => {
  const order = await reserve()
  await db.query("update ticket_orders set expires_at=now()-interval '1 minute' where reference=$1", [order.reference])
  assert.equal(await settle(order.reference, 1000), 'expired')
  assert.equal(await settle(order.reference, 1000), 'expired')
  const tickets = await db.query('select id from tickets where order_id=(select id from ticket_orders where reference=$1)', [order.reference])
  assert.equal(tickets.rows.length, 0)
})
test('capacity cannot be oversold or reduced below paid and reserved tickets', async () => {
  const count = await db.query<{ total: number }>("select sum(quantity)::integer total from ticket_orders where ticket_type_id=$1 and status in ('pending','paid')", [type])
  await db.query('update ticket_types set capacity=$1 where id=$2', [count.rows[0].total + 1, type])
  const outcomes = await Promise.allSettled([reserve(), reserve()])
  assert.equal(outcomes.filter(r => r.status === 'fulfilled').length, 1)
  assert.match(String(outcomes.find(r => r.status === 'rejected')?.reason), /SOLD_OUT/)
  await asUser(admin, () => assert.rejects(db.query("select configure_ticket_type($1,'edition-8','Test',1000,0,'active')", [type]), /CAPACITY_BELOW_ALLOCATED/))
  await db.query('update ticket_types set capacity=100 where id=$1', [type])
})
test('RLS and RPC privileges deny customers and non-staff', async () => {
  await db.exec('set role anon')
  try {
    await assert.rejects(db.query('select * from ticket_orders'), /permission denied/)
    await assert.rejects(reserve(), /permission denied/)
  } finally { await db.exec('reset role') }
  await asUser(outsider, async () => {
    assert.equal((await db.query('select * from tickets')).rows.length, 0)
    assert.equal((await db.query('select * from payment_transactions')).rows.length, 0)
    await assert.rejects(db.query("select check_in_ticket('edition-8','bad','Gate',true)"), /FORBIDDEN/)
    await assert.rejects(settle('anything', 1000), /permission denied/)
  })
})
test('check-in is single-use, enforces test mode and rejects suspended staff', async () => {
  const order = await reserve()
  await settle(order.reference, 1000)
  const ticket = (await db.query<{ qr_token: string; ticket_code: string }>('select qr_token,ticket_code from tickets where order_id=(select id from ticket_orders where reference=$1)', [order.reference])).rows[0]
  await asUser(checker, async () => {
    const scan = async (input: string, mode: boolean) => (await db.query<{ result: { result: string } }>("select check_in_ticket('edition-8',$1,'Gate A',$2) result", [input, mode])).rows[0].result.result
    assert.equal(await scan(ticket.ticket_code, false), 'wrong_mode')
    assert.equal(await scan('CM-TICKET:' + ticket.qr_token, true), 'accepted')
    assert.equal(await scan(ticket.ticket_code, true), 'already_used')
    assert.equal(await scan('TKT-NOT-REAL', true), 'invalid')
  })
  await db.query("update user_profiles set status='suspended' where id=$1", [checker])
  await asUser(checker, () => assert.rejects(db.query("select check_in_ticket('edition-8',$1,'Gate',true)", [ticket.ticket_code]), /FORBIDDEN/))
  await db.query("update user_profiles set status='active' where id=$1", [checker])
  await asUser(admin, () => assert.rejects(db.query("select void_ticket($1,'edition-8')", [ticket.ticket_code]), /ALREADY_USED/))
})
test('failed payments never issue tickets and void tickets cannot enter', async () => {
  const failed = await reserve()
  assert.equal(await settle(failed.reference, 1000, randomUUID(), 'failed'), 'failed')
  await assert.rejects(settle(failed.reference, 1000), /PAYMENT_STATE_CONFLICT/)
  const order = await reserve()
  await settle(order.reference, 1000)
  const code = (await db.query<{ ticket_code: string }>('select ticket_code from tickets where order_id=(select id from ticket_orders where reference=$1)', [order.reference])).rows[0].ticket_code
  await asUser(admin, () => db.query("select void_ticket($1,'edition-8')", [code]))
  await asUser(checker, async () => {
    const result = await db.query<{ result: { result: string } }>("select check_in_ticket('edition-8',$1,'Gate',true) result", [code])
    assert.equal(result.rows[0].result.result, 'void')
  })
})

test('manual WhatsApp orders stay unpaid; only staff with a verified receipt can issue tickets', async () => {
  const request = randomUUID()
  const referralSources = ['instagram', 'influencer_willy_namaso']
  const reference = await manual(classic, request, 'manuel', referralSources)
  assert.equal(await manual(classic, request, 'manuel', referralSources), reference)
  await assert.rejects(manual(classic, request, 'youana'), /REQUEST_CONFLICT/)
  await assert.rejects(manual(classic, request, 'manuel', ['friends']), /REQUEST_CONFLICT/)
  const order = (await db.query<{ id: string; status: string; total_xaf: number; referral_sources: string[] }>('select id,status,total_xaf,referral_sources from ticket_orders where reference=$1', [reference])).rows[0]
  assert.equal(order.status, 'pending'); assert.equal(order.total_xaf, 1000)
  assert.deepEqual(order.referral_sources, referralSources)
  assert.equal((await db.query('select id from tickets where order_id=$1', [order.id])).rows.length, 0)
  await asUser(outsider, () => assert.rejects(db.query("select confirm_manual_payment('edition-8',$1,1000,'RECEIPT-001')", [reference]), /FORBIDDEN/))
  await asUser(checker, () => assert.rejects(db.query("select confirm_manual_payment('edition-8',$1,1000,'RECEIPT-001')", [reference]), /FORBIDDEN/))
  await asUser(admin, async () => {
    await assert.rejects(db.query("select confirm_manual_payment('edition-8',$1,2000,'RECEIPT-001')", [reference]), /AMOUNT_MISMATCH/)
    await db.query("select confirm_manual_payment('edition-8',$1,1000,'RECEIPT-001')", [reference])
    await db.query("select confirm_manual_payment('edition-8',$1,1000,'RECEIPT-001')", [reference])
  })
  const tickets = (await db.query<{ is_test: boolean }>('select is_test from tickets where order_id=$1', [order.id])).rows
  assert.deepEqual(tickets, [{ is_test: false }])
  const second = await manual(vip)
  await asUser(admin, () => assert.rejects(db.query("select confirm_manual_payment('edition-8',$1,2000,'receipt-001')", [second]), /unique constraint/))
  assert.equal((await db.query<{ status: string }>('select status from ticket_orders where reference=$1', [second])).rows[0].status, 'pending')
  await assert.rejects(settle(reference, 1000), /WRONG_PROVIDER/)
})

test('real categories share an edition capacity and expired receipts cannot oversell it', async () => {
  await db.exec("update ticket_orders set status='expired',expires_at=now()-interval '1 minute' where not is_test and status='pending'; update event_editions set ticket_capacity=2 where id='edition-8'")
  const attempts = await Promise.allSettled([manual(classic), manual(vip)])
  assert.equal(attempts.filter(r => r.status === 'fulfilled').length, 1)
  assert.match(String(attempts.find(r => r.status === 'rejected')?.reason), /SOLD_OUT/)
  const reservation = attempts.find(r => r.status === 'fulfilled')!.value
  await db.query("update ticket_orders set expires_at=now()-interval '1 minute' where reference=$1", [reservation])
  const replacement = await manual(vip)
  await asUser(admin, () => assert.rejects(db.query("select confirm_manual_payment('edition-8',$1,(select total_xaf from ticket_orders where reference=$1),'LATE-RECEIPT')", [reservation]), /SOLD_OUT_REVIEW_PAYMENT/))
  await db.query("update ticket_orders set expires_at=now()-interval '1 minute' where reference=$1", [replacement])
  await asUser(admin, () => db.query("select confirm_manual_payment('edition-8',$1,(select total_xaf from ticket_orders where reference=$1),'LATE-RECEIPT')", [reservation]))
  const catalog = await db.query<{ available: number }>("select available from ticket_catalog('edition-8',false)")
  assert.ok(catalog.rows.every(row => row.available === 0))
  await db.exec("update event_editions set ticket_capacity=500 where id='edition-8'")
})

test('email-free checkout stores null, keeps retries safe and limits reservations by phone', async () => {
  await db.exec("update event_editions set ticket_capacity=5000 where id='edition-8'; update ticket_types set capacity=5000 where not is_test")
  const phone = '+237677654321', request = randomUUID()
  const reserveWithoutEmail = async (id = randomUUID(), number = phone, email: string | null = '') => (await db.query<{ reference: string }>("select reserve_manual_ticket_order('edition-8',$1,1,'Phone Buyer',$2,$3,$4,$5,'manuel','{}'::text[]) reference", [classic, email, number, id, hash])).rows[0].reference
  const reference = await reserveWithoutEmail(request)
  assert.equal(await reserveWithoutEmail(request, phone, null), reference)
  const order = (await db.query<{ customer_email: string | null; customer_phone: string; status: string }>('select customer_email,customer_phone,status from ticket_orders where reference=$1', [reference])).rows[0]
  assert.deepEqual(order, { customer_email: null, customer_phone: phone, status: 'pending' })
  await assert.rejects(reserveWithoutEmail(request, '+237677654322'), /REQUEST_CONFLICT/)
  await assert.rejects(reserveWithoutEmail(request, phone, 'changed@example.com'), /REQUEST_CONFLICT/)
  for (let i = 0; i < 4; i++) await reserveWithoutEmail()
  await assert.rejects(reserveWithoutEmail(randomUUID(), phone, 'different@example.com'), /RATE_LIMITED/)
  assert.ok(await reserveWithoutEmail(randomUUID(), '+237677654322'))
  const testReference = (await db.query<{ reference: string }>("select reserve_ticket_order($1,1,'Test Phone Buyer',null,'+237677654323',$2,$3,true,'{}'::text[]) reference", [type, randomUUID(), hash])).rows[0].reference
  assert.equal((await db.query<{ customer_email: string | null }>('select customer_email from ticket_orders where reference=$1', [testReference])).rows[0].customer_email, null)
})

test('referral stats count unique buyers and paid tickets, excluding unpaid and test orders', async () => {
  const before = await asUser(admin, () => db.query<{ referral_source: string; customer_count: number; ticket_count: number }>("select * from ticket_referral_stats('edition-8')"))
  const paidReferralOrder = async (phone: string, referralSources: string[]) => {
    const request = randomUUID()
    const reference = (await db.query<{ reference: string }>(
      "select reserve_manual_ticket_order('edition-8',$1,1,'Referral Buyer',null::text,$2,$3,$4,'manuel',$5::text[]) reference",
      [classic, phone, request, hash, referralSources],
    )).rows[0].reference
    await asUser(admin, () => db.query(
      "select confirm_manual_payment('edition-8',$1,1000,$2)",
      [reference, 'REFERRAL-' + randomUUID()],
    ))
  }
  const sameBuyerPhone = '+237600000001'
  await paidReferralOrder(sameBuyerPhone, ['influencer_tik_dengue'])
  await paidReferralOrder(sameBuyerPhone, ['influencer_tik_dengue', 'influencer_willy_namaso'])
  await paidReferralOrder('+237600000002', ['influencer_willy_namaso'])
  const unpaid = await manual(classic, randomUUID(), 'manuel', ['influencer_tik_dengue'])
  const testOrder = await reserve(1, randomUUID(), hash, ['influencer_tik_dengue'])
  await settle(testOrder.reference, 1000)
  await assert.rejects(asUser(outsider, () => db.query("select * from ticket_referral_stats('edition-8')")), /FORBIDDEN/)
  assert.ok(unpaid)

  const after = await asUser(admin, () => db.query<{ referral_source: string; customer_count: number; ticket_count: number }>("select * from ticket_referral_stats('edition-8')"))
  const beforeStats = new Map(before.rows.map(row => [row.referral_source, row]))
  const afterStats = new Map(after.rows.map(row => [row.referral_source, row]))
  const tikBefore = beforeStats.get('influencer_tik_dengue')!
  const tikAfter = afterStats.get('influencer_tik_dengue')!
  assert.equal(tikAfter.customer_count - tikBefore.customer_count, 1)
  assert.equal(tikAfter.ticket_count - tikBefore.ticket_count, 2)
  const willyBefore = beforeStats.get('influencer_willy_namaso')!
  const willyAfter = afterStats.get('influencer_willy_namaso')!
  assert.equal(willyAfter.customer_count - willyBefore.customer_count, 2)
  assert.equal(willyAfter.ticket_count - willyBefore.ticket_count, 2)
})
