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
    const { payload } = body;

    // 무료 등급에서 가장 안정적이고 한도가 넉넉한(일 500회) 모델을 우선 호출
    const models = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];
    let lastStatus = 500;
    let lastErrorMsg = 'AI 응답을 받지 못했습니다.';

    for (const modelName of models) {
      try {
        const response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': apiKey,
            },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(9000),
          }
        );

        const rawText = await response.text();
        let data;
        try {
          data = JSON.parse(rawText);
        } catch {
          lastStatus = response.status || 500;
          lastErrorMsg = `서버 응답 해석 오류 (${response.status})`;
          continue;
        }

        if (response.ok && !data.error && data.candidates?.[0]?.content?.parts?.[0]?.text) {
          return res.status(200).json(data);
        }

        lastStatus = response.status || 500;
        lastErrorMsg = data.error?.message || lastErrorMsg;
      } catch (err) {
        lastErrorMsg = err.name === 'TimeoutError'
          ? 'AI가 리포트를 작성하는 데 시간이 조금 더 걸리고 있어요. 한 번 더 눌러주세요!'
          : err.message;
      }
    }

    return res.status(lastStatus).json({ error: lastErrorMsg });
  } catch (error) {
    return res.status(500).json({ error: `서버 연결 오류: ${error.message}` });
  }
};
