const express = require('express');
const cors = require('cors');
const twilio = require('twilio');

const app = express();

app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

app.options('*', cors());
app.use(express.json());

const TWILIO_SID   = process.env.TWILIO_SID;
const TWILIO_TOKEN = process.env.TWILIO_TOKEN;
const TWILIO_FROM  = process.env.TWILIO_FROM;

app.get('/', (req, res) => {
  res.json({ status: 'Select Floor SMS Server running' });
});

app.post('/send-sms', async (req, res) => {
  const { to, body } = req.body;
  if (!to || !body) {
    return res.status(400).json({ ok: false, error: 'Missing to or body' });
  }
  try {
    const client = twilio(TWILIO_SID, TWILIO_TOKEN);
    const message = await client.messages.create({ to, from: TWILIO_FROM, body });
    res.json({ ok: true, sid: message.sid });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/parse-estimate', async (req, res) => {
  const { text } = req.body;
  if (!text) return res.status(400).json({ ok: false, error: 'Missing text' });
  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': process.env.ANTHROPIC_KEY,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 1000,
        messages: [{
          role: 'user',
          content: `Parse this flooring estimate description and return ONLY a JSON object with no markdown:
{
  "company": "builder company name",
  "contact": "contact person name",
  "phone": "phone number",
  "email": "email if mentioned",
  "items": [
    {"desc": "full item description", "qty": 123.45, "price": 6.49}
  ]
}

Description: "${text}"

Extract all line items with quantities and prices. If a flat amount is mentioned (like "floor prep $1000"), use qty=1 and price=1000. Be precise with numbers.`
        }]
      })
    });
    const data = await response.json();
    const parsed = JSON.parse(data.content?.[0]?.text || '{}');
    res.json({ ok: true, data: parsed });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`SMS server running on port ${PORT}`));
