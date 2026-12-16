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

    const requested = Array.isArray(model) ? model[0] : (model || 'gemini-4-hydrogen');

    // 계정에 열린 텍스트 모델 6개를 우선순위대로 자동 우회
    const candidateModels = requested.includes('lite')
      ? [
          'gemini-3.5-flash-lite',
          'gemini-3.1-flash-lite',
          'gemini-3.8-flash',
          'gemini-3.6-flash',
          'gemini-3-flash',
        ]
      : [
          'gemini-4-hydrogen',
          'gemini-3.8-flash',
          'gemini-3.6-flash',
          'gemini-3-flash',
          'gemini-3.5-flash-lite',
          'gemini-3.1-flash-lite',
        ];

    let lastStatus = 500;
    let lastErrorMsg = 'AI 서버 연결에 실패했습니다.';

    for (const currentModel of candidateModels) {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${currentModel}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify(payload),
        }
      );

      const rawText = await response.text();
      let data;
      try {
        data = JSON.parse(rawText);
      } catch {
        lastStatus = response.status || 500;
        lastErrorMsg = `AI 응답 해석 오류 (${currentModel})`;
        continue;
      }

      if (response.ok && !data.error && data.candidates?.[0]?.content?.parts?.[0]?.text) {
        return res.status(200).json(data);
      }

      lastStatus = response.status || 500;
      lastErrorMsg = data.error?.message || lastErrorMsg;
    }

    if (lastErrorMsg.includes('high demand') || lastStatus === 503 || lastStatus === 429) {
      return res.status(503).json({
        error: '현재 구글 AI 무료 서버에 접속자가 일시적으로 몰려 있어요. 10~20초 뒤에 다시 한 번만 눌러주세요!',
      });
    }

    return res.status(lastStatus).json({ error: lastErrorMsg });
  } catch (error) {
    return res.status(500).json({ error: `서버 연결 오류: ${error.message}` });
  }
};
