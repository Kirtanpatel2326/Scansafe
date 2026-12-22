const https = require('https');

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) {
  console.error('GEMINI_API_KEY environment variable is required.');
  process.exit(1);
}

https.get('https://generativelanguage.googleapis.com/v1beta/models', {
  headers: { 'x-goog-api-key': apiKey },
}, (res) => {
  let data = '';
  res.on('data', chunk => { data += chunk; });
  res.on('end', () => {
    const models = JSON.parse(data).models || [];
    models.forEach(m => console.log(m.name));
  });
});
