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

// Helper: strip markdown fences and extract JSON from Claude's response
function extractJSON(text) {
  if (!text) throw new Error('Empty response from Claude');
  let cleaned = text.trim();
  // Remove ```json ... ``` or ``` ... ``` wrappers
  cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '').trim();
  // Fallback: grab the first {...} block if there's still surrounding text
  if (!cleaned.startsWith('{')) {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (match) cleaned = match[0];
  }
  return JSON.parse(cleaned);
}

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
    console.error('SMS error:', err.message);
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/parse-estimate', async (req, res) => {
  const { text } = req.body;
  if (!text) return res.status(400).json({ ok: false, error: 'Missing text' });

  console.log('[parse-estimate] Input:', text);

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
          content: `You are a JSON-only API. Return ONLY a raw JSON object. Do NOT wrap it in markdown code fences. Do NOT add any commentary before or after. Your entire response must be parseable by JSON.parse().

Schema:
{
  "company": "builder company name or empty string",
  "contact": "contact person name or empty string",
  "phone": "phone number or empty string",
  "email": "email or empty string",
  "items": [
    {"desc": "full item description", "qty": 123.45, "price": 6.49}
  ]
}

Rules:
- Extract all line items with quantities and prices
- If a flat amount is mentioned (like "floor prep $1000"), use qty=1 and price=1000
- Be precise with numbers
- If a field is unknown, use an empty string (or empty array for items)
- Return ONLY the JSON, nothing else

Description: "${text}"`
        }]
      })
    });

    const data = await response.json();

    // If Anthropic itself returned an error (bad key, rate limit, etc.)
    if (!response.ok || data.error) {
      console.error('[parse-estimate] Anthropic API error:', JSON.stringify(data));
      return res.status(500).json({
        ok: false,
        error: data.error?.message || 'Anthropic API error',
        details: data
      });
    }

    const rawText = data.content?.[0]?.text || '';
    console.log('[parse-estimate] Claude raw output:', rawText);

    let parsed;
    try {
      parsed = extractJSON(rawText);
    } catch (parseErr) {
      console.error('[parse-estimate] JSON parse failed. Raw was:', rawText);
      return res.status(500).json({
        ok: false,
        error: 'Could not parse Claude response as JSON',
        raw: rawText
      });
    }

    console.log('[parse-estimate] Parsed successfully:', JSON.stringify(parsed));
    res.json({ ok: true, data: parsed });

  } catch (err) {
    console.error('[parse-estimate] Unexpected error:', err.message, err.stack);
    res.status(500).json({ ok: false, error: err.message });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`SMS server running on port ${PORT}`));
