// Netlify Function: fall alert — SMS + voice call.
// Auto-selects a provider from environment variables:
//   Mainland China:  Aliyun SMS (dysmsapi) + Aliyun voice (dyvmsapi), no npm deps.
//   International:   Twilio SMS + voice.
//
// ---- Aliyun (China) ----
//   ALIYUN_ACCESS_KEY_ID
//   ALIYUN_ACCESS_KEY_SECRET
//   ALIYUN_SMS_SIGN        (approved 短信签名, e.g. "安护")
//   ALIYUN_SMS_TEMPLATE    (approved 短信模板 code, e.g. "SMS_1234567")
//   ALIYUN_SMS_PARAM       (optional JSON, default "{}")
//   ALIYUN_VOICE_TTS_CODE  (optional approved 语音 TTS 模板 code, e.g. "TTS_1234567")
//   ALIYUN_VOICE_NUMBER    (optional 语音主叫号码 you purchased)
//   ALIYUN_VOICE_PARAM     (optional JSON, default "{}")
// ---- Twilio (International) ----
//   TWILIO_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM
const crypto = require('crypto');

const ALIYUN = !!(process.env.ALIYUN_ACCESS_KEY_ID && process.env.ALIYUN_ACCESS_KEY_SECRET && process.env.ALIYUN_SMS_SIGN && process.env.ALIYUN_SMS_TEMPLATE);
const TWILIO = !!(process.env.TWILIO_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM);

const T = {
  zh: { sms: '⚠️ 跌倒报警：检测到家人可能摔倒，请尽快联系确认。', say: '紧急提醒：检测到家人可能摔倒，请尽快联系确认。', voice: 'Polly.Zhiyu' },
  en: { sms: '⚠️ Fall alert: a fall was detected for your family member. Please contact them immediately.', say: 'Emergency alert: a fall was detected for your family member. Please contact them immediately.', voice: 'Polly.Joanna' },
  ko: { sms: '⚠️ 낙상 알림: 가족의 낙상이 감지되었습니다. 즉시 연락해 확인해 주세요.', say: '긴급 알림: 가족의 낙상이 감지되었습니다. 즉시 연락해 확인해 주세요.', voice: 'Polly.Seoyeon' }
};

/* ---------- Twilio ---------- */
function twilioAuth() { return 'Basic ' + Buffer.from(process.env.TWILIO_SID + ':' + process.env.TWILIO_AUTH_TOKEN).toString('base64'); }
async function twilioPost(path, params) {
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${process.env.TWILIO_SID}${path}`, {
    method: 'POST',
    headers: { Authorization: twilioAuth(), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params).toString()
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${res.status} ${text.slice(0, 200)}`);
  return text;
}
async function twilioSMS(to, lang) { const t = T[lang] || T.zh; await twilioPost('/Messages.json', { To: to, From: process.env.TWILIO_FROM, Body: t.sms }); }
async function twilioCall(to, lang) { const t = T[lang] || T.zh; await twilioPost('/Calls.json', { To: to, From: process.env.TWILIO_FROM, Twiml: `<Response><Say voice="${t.voice}">${t.say}</Say><Pause length="2"/><Say voice="${t.voice}">${t.say}</Say></Response>` }); }

/* ---------- Aliyun RPC signing ---------- */
function pct(s) { return encodeURIComponent(s).replace(/\+/g, '%20').replace(/\*/g, '%2A').replace(/%7E/g, '~'); }
function ts() { return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'); }
async function aliyunRPC(endpoint, action, version, params) {
  const all = Object.assign({
    AccessKeyId: process.env.ALIYUN_ACCESS_KEY_ID,
    Action: action,
    Format: 'JSON',
    RegionId: 'cn-hangzhou',
    SignatureMethod: 'HMAC-SHA1',
    SignatureNonce: crypto.randomUUID(),
    SignatureVersion: '1.0',
    Timestamp: ts(),
    Version: version
  }, params);
  const canonical = Object.keys(all).sort().map(function (k) { return pct(k) + '=' + pct(String(all[k])); }).join('&');
  const stringToSign = 'GET&%2F&' + pct(canonical);
  const sig = crypto.createHmac('sha1', process.env.ALIYUN_ACCESS_KEY_SECRET + '&').update(stringToSign).digest('base64');
  const res = await fetch(`https://${endpoint}/?${canonical}&Signature=${pct(sig)}`, { method: 'GET' });
  const text = await res.text();
  let j; try { j = JSON.parse(text); } catch (e) { throw new Error('Aliyun non-JSON: ' + text.slice(0, 200)); }
  if (j.Code && j.Code !== 'OK') throw new Error(j.Code + (j.Message ? ' ' + j.Message : ''));
  return j;
}
async function aliyunSMS(to) {
  await aliyunRPC('dysmsapi.aliyuncs.com', 'SendSms', '2017-05-25', {
    PhoneNumbers: to, SignName: process.env.ALIYUN_SMS_SIGN, TemplateCode: process.env.ALIYUN_SMS_TEMPLATE, TemplateParam: process.env.ALIYUN_SMS_PARAM || '{}'
  });
}
async function aliyunVoice(to) {
  await aliyunRPC('dyvmsapi.aliyuncs.com', 'SingleCallByTts', '2017-05-25', {
    CalledNumber: to, CalledShowNumber: process.env.ALIYUN_VOICE_NUMBER, TtsCode: process.env.ALIYUN_VOICE_TTS_CODE, TtsParam: process.env.ALIYUN_VOICE_PARAM || '{}', PlayTimes: '2'
  });
}

/* ---------- normalize number ---------- */
function normTo(raw) {
  let n = String(raw || '').replace(/[^\d]/g, '');
  if (n.length === 13 && n.startsWith('86')) n = n.slice(2); // +86 → 11-digit domestic
  return n;
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'POST,OPTIONS'
};

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers: CORS, body: '' };
  if (event.httpMethod !== 'POST') return { statusCode: 405, headers: CORS, body: JSON.stringify({ ok: false, error: 'method not allowed' }) };

  let b = {};
  try { b = JSON.parse(event.body || '{}'); } catch (e) { b = {}; }
  const to = normTo(b.to);
  const lang = T[b.lang] ? b.lang : 'zh';
  const mode = b.mode === 'sms' ? 'sms' : b.mode === 'call' ? 'call' : 'both';
  if (!to) return { statusCode: 400, headers: CORS, body: JSON.stringify({ ok: false, error: 'missing "to"' }) };

  let attempted = 0, succeeded = 0;
  const notes = [];

  if (mode !== 'call') {
    if (ALIYUN) { attempted++; try { await aliyunSMS(to); succeeded++; } catch (e) { notes.push('sms: ' + (e && e.message || e)); } }
    else if (TWILIO) { attempted++; try { await twilioSMS(to, lang); succeeded++; } catch (e) { notes.push('sms: ' + (e && e.message || e)); } }
    else notes.push('sms: no provider configured');
  }
  if (mode !== 'sms') {
    const voiceAliyun = ALIYUN && process.env.ALIYUN_VOICE_TTS_CODE && process.env.ALIYUN_VOICE_NUMBER;
    if (voiceAliyun) { attempted++; try { await aliyunVoice(to); succeeded++; } catch (e) { notes.push('call: ' + (e && e.message || e)); } }
    else if (TWILIO) { attempted++; try { await twilioCall(to, lang); succeeded++; } catch (e) { notes.push('call: ' + (e && e.message || e)); } }
    else notes.push('call: no provider configured');
  }

  if (attempted === 0) return { statusCode: 500, headers: CORS, body: JSON.stringify({ ok: false, error: 'no provider configured. Set Aliyun or Twilio env vars.' }) };
  return { statusCode: 200, headers: CORS, body: JSON.stringify({ ok: succeeded > 0, smsOk: succeeded > 0, notes }) };
};
