const express = require('express');
const cors = require('cors');
const twilio = require('twilio');

const app = express();
app.use(cors());
app.use(express.json());

const TWILIO_SID   = 'AC32c178632fe20ac80aa2f562e32d2dfb';
const TWILIO_TOKEN = '6e1968351725cc2896112e06d76076f9';
const TWILIO_FROM  = '+12056196030';

const client = twilio(TWILIO_SID, TWILIO_TOKEN);

app.get('/', (req, res) => {
  res.json({ status: 'Select Floor SMS Server running' });
});

app.post('/send-sms', async (req, res) => {
  const { to, body } = req.body;
  if (!to || !body) {
    return res.status(400).json({ ok: false, error: 'Missing to or body' });
  }
  try {
    const message = await client.messages.create({
      to,
      from: TWILIO_FROM,
      body
    });
    res.json({ ok: true, sid: message.sid });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`SMS server running on port ${PORT}`));
