const fs = require('fs');
const path = require('path');
const pool = require('../db/pool');

async function generateSummary(recordingId, audioFilePath) {
  // If file doesn't exist or is too small, mark as failed — don't leave as 'ready' with no content
  const fileOk = audioFilePath && fs.existsSync(audioFilePath) && fs.statSync(audioFilePath).size > 2000;
  if (!fileOk) {
    console.warn(`[AI] Recording file missing or empty (${audioFilePath}) — marking failed`);
    await pool.query(
      `UPDATE recordings SET status='failed', completed_at=NOW() WHERE id=$1`,
      [recordingId]
    ).catch(() => {});
    return;
  }

  if (!process.env.OPENAI_API_KEY) {
    console.log('[AI] No OPENAI_API_KEY — marking recording ready without summary');
    await pool.query(
      `UPDATE recordings SET status='ready', ai_summary=$1, completed_at=NOW() WHERE id=$2`,
      [JSON.stringify({ issue: 'AI summary not configured', resolution: 'Set OPENAI_API_KEY in .env to enable AI summaries', sentiment: 'neutral', action_items: ['Configure OpenAI API key'] }), recordingId]
    );
    return;
  }

  try {
    const fetch = require('node-fetch');
    const FormData = require('form-data');

    // STEP 1: Transcribe with Whisper
    let transcript = '';
    if (audioFilePath && fs.existsSync(audioFilePath)) {
      console.log(`[AI] Transcribing ${audioFilePath} with Whisper...`);
      const formData = new FormData();
      formData.append('file', fs.createReadStream(audioFilePath), {
        filename: path.basename(audioFilePath),
        contentType: 'audio/mp4',
      });
      formData.append('model', 'whisper-1');
      formData.append('response_format', 'text');

      const transcriptRes = await fetch('https://api.openai.com/v1/audio/transcriptions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
          ...formData.getHeaders(),
        },
        body: formData,
      });

      if (!transcriptRes.ok) {
        throw new Error(`Whisper API error: ${transcriptRes.status} ${await transcriptRes.text()}`);
      }
      transcript = await transcriptRes.text();
      console.log(`[AI] Transcript: ${transcript.length} chars`);
    } else {
      console.warn('[AI] No audio file — skipping transcription');
    }

    // STEP 2: Generate structured summary with GPT-4o-mini
    let parsedSummary = null;
    if (transcript) {
      const summaryRes = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          max_tokens: 600,
          messages: [
            {
              role: 'system',
              content: 'You are a customer support analyst. Respond ONLY with a valid JSON object. No markdown, no explanation.',
            },
            {
              role: 'user',
              content: `Analyze this customer support call transcript and return a JSON object with exactly these fields:
{
  "issue": "1-2 sentence description of the customer's main issue",
  "resolution": "1-2 sentence description of the resolution or current status",
  "sentiment": "positive" or "neutral" or "negative",
  "action_items": ["array", "of", "follow-up", "action", "strings"],
  "duration_summary": "brief note on call efficiency"
}

Transcript:
${transcript.slice(0, 3000)}`,
            },
          ],
        }),
      });

      if (!summaryRes.ok) {
        throw new Error(`GPT API error: ${summaryRes.status} ${await summaryRes.text()}`);
      }

      const summaryData = await summaryRes.json();
      const rawSummary = summaryData.choices[0].message.content.trim();
      console.log(`[AI] Raw summary: ${rawSummary.substring(0, 200)}`);

      try {
        parsedSummary = JSON.parse(rawSummary.replace(/```json|```/g, '').trim());
      } catch {
        parsedSummary = {
          issue: 'Summary parsing failed',
          resolution: rawSummary.substring(0, 300),
          sentiment: 'neutral',
          action_items: ['Review call manually'],
          duration_summary: 'Auto-generated',
        };
      }
    }

    // STEP 3: Save to DB
    await pool.query(
      `UPDATE recordings SET transcript=$1, ai_summary=$2, status='ready', completed_at=NOW() WHERE id=$3`,
      [transcript || null, parsedSummary ? JSON.stringify(parsedSummary) : null, recordingId]
    );
    console.log(`[AI] Summary saved for recording ${recordingId}`);

  } catch (err) {
    console.error('[AI] generateSummary error:', err.message);
    // Always mark ready — never leave stuck in processing
    await pool.query(
      `UPDATE recordings SET status='ready', completed_at=NOW() WHERE id=$1`,
      [recordingId]
    ).catch(() => {});
  }
}

module.exports = { generateSummary };
