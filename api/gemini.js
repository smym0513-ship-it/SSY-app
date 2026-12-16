module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: '허용되지 않은 요청 방식입니다.' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'Vercel 환경변수에 GEMINI_API_KEY가 설정되지 않았습니다.' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const { payload, model } = body;
    const requested = Array.isArray(model) ? model[0] : (model || 'gemini-3.5-flash-lite');

    // Vercel 무료 서버 10초 제한 안에 끝나도록 모델별 대기 시간 제한 설정
    const attempts = requested.includes('lite')
      ? [
          { name: 'gemini-3.5-flash-lite', timeout: 5500 },
          { name: 'gemini-3.8-flash', timeout: 3500 },
        ]
      : [
          { name: 'gemini-4-hydrogen', timeout: 3500 },
          { name: 'gemini-3.5-flash-lite', timeout: 5500 },
        ];

    let lastStatus = 500;
    let lastErrorMsg = 'AI 서버 응답이 지연되고 있습니다.';

    for (const item of attempts) {
      try {
        const response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${item.name}:generateContent`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': apiKey,
            },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(item.timeout),
          }
        );

        const rawText = await response.text();
        let data;
        try {
          data = JSON.parse(rawText);
        } catch {
          lastStatus = response.status || 500;
          continue;
        }

        if (response.ok && !data.error && data.candidates?.[0]?.content?.parts?.[0]?.text) {
          return res.status(200).json(data);
        }

        lastStatus = response.status || 500;
        lastErrorMsg = data.error?.message || lastErrorMsg;
      } catch (err) {
        lastErrorMsg = err.name === 'TimeoutError' ? '모델 응답 시간 초과' : err.message;
      }
    }

    return res.status(503).json({
      error: '일시적으로 AI 서버 응답이 늦어지고 있어요. 5초 뒤에 다시 한 번 눌러주세요!',
    });
  } catch (error) {
    return res.status(500).json({ error: `서버 연결 오류: ${error.message}` });
  }
};
