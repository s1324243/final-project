require('dotenv').config();

const OpenAI = require('openai');
const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY
});

const express = require('express');
const app = express();
const http = require('http');
const server = http.createServer(app);
const { Server } = require("socket.io");
const io = new Server(server);

const path = require('path');

app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json());

app.get('/liveplanner.html', (req, res) => {
  console.log("HIT /liveplanner.html");
  res.sendFile(__dirname + '/public/liveplanner.html');
});

app.post('/api/', async (req, res) => {
  try {
    const { artist, venue, departure, budget, date } = req.body;
// 会場の緯度・経度を取得
const geoRes = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(venue)}&format=json&limit=1`, {
  headers: { 'User-Agent': 'LivePlanner/1.0' }
});
const geoData = await geoRes.json();
let weatherInfo = "天気情報取得できず";
if (geoData.length > 0) {
  const lat = geoData[0].lat;
  const lon = geoData[0].lon;
  // 天気を取得
  const weatherRes = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum&timezone=Asia%2FTokyo&start_date=${date}&end_date=${date}`);
  const weatherData = await weatherRes.json();
  if (weatherData.daily) {
    const maxTemp = weatherData.daily.temperature_2m_max[0];
    const minTemp = weatherData.daily.temperature_2m_min[0];
    const rain = weatherData.daily.precipitation_sum[0];
    weatherInfo = `最高気温${maxTemp}℃、最低気温${minTemp}℃、降水量${rain}mm`;
  }
}
    const prompt = `
以下のJSON形式のみで回答してください。
{
  "artist": "",
  "venue": "",
  "transport": "",
  "hotel": "",
  "weather": {
    "forecast": "",
    "clothing": "",
    "items": []
  },
  "nearby": {
    "restaurants": [],
    "spots": []
  },
  "schedule": [
    { "time": "", "plan": "" }
  ],
  "budget_breakdown": {
    "transport": "",
    "hotel": "",
    "food": "",
    "total": ""
  }
}

推し: ${artist}
ライブ会場: ${venue}
日程: ${date}
出発地: ${departure}
予算: ${budget}円
当日の実際の天気: ${weatherInfo}
ライブ遠征プランを作成してください。
`;
const response = await openai.chat.completions.create({
      model: "gpt-4.1-mini",
      messages: [
        {
          role: "user",
          content: prompt
        }
      ]
    });

    const result = response.choices[0].message.content;
console.log(result);

const clean = result
  .replace(/```json/g, "")
  .replace(/```/g, "")
  .trim();

res.json(JSON.parse(clean));
  } catch (error) {
    console.error(error);
    res.status(500).json({
      error: error.message
    });
  }
});
io.on('connection', (socket) => {
  socket.on('user connected', (clientId) => {
    socket.clientId = clientId;
    console.log(clientId + ' connected');
    socket.emit('welcome', clientId);
    socket.broadcast.emit('user joined', clientId);
  });
  socket.on('chat message', (msg) => {
    io.emit('chat message', {
      ...msg,
      timestamp: Date.now()
    });
  });

  socket.on('join', (room) => {
    socket.join(room);
  });

  socket.on('sensor', (data) => {
    socket.to('game').emit('sensor', data);
  });

  socket.on('disconnect', () => {
    if (socket.clientId) {
      io.emit('user left', socket.clientId);
    }
  });
});

const PORT = process.env.PORT || 8080;

server.listen(PORT, () => {
  console.log("SERVER LOADED");
});


app.get('/debug', (req, res) => {
  const fs = require('fs');
  const files = fs.readdirSync(__dirname + '/public');
  res.json({ files });
});
