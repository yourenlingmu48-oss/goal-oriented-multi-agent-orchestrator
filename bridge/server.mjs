import express from 'express';
import { Codex } from '@openai/codex-sdk';

const app = express();
app.use(express.json({ limit: '50mb' }));

// Codexインスタンスの初期化（Gitリポジトリ信頼チェック回避を保持）
const codex = new Codex({
  skipGitRepoCheck: true
});

// n8n / Dify / OpenAI互換の全レスポンスプロパティを完全保持
const createResponse = (text) => ({
  result_text: text,
  text: text,
  answer: text,
  data: { outputs: { text: text, answer: text } },
  status: "success"
});

// 通信処理関数（15分 / 900,000ms 対応）
const handleAgentRequest = async (req, res) => {
  // リクエスト・レスポンス個別のタイムアウトを15分（900,000ms）に設定
  req.setTimeout(900000);
  res.setTimeout(900000);

  const { model, agent_role, system_prompt, user_prompt, messages } = req.body;
  const roleName = agent_role || '汎用AIエージェント';

  // ChatGPTアカウントで400エラーになる 'gpt-4o' の固定を防止し、安全にモデルを設定
  let threadOptions = {
    skipGitRepoCheck: true
  };
  if (model && model !== 'gpt-4o' && model !== 'gpt-4') {
    threadOptions.model = model;
  }

  console.log(`\n[${new Date().toLocaleTimeString()}] 🤖 実行指示受領: 【${roleName}】(15分超長時間モード)`);

  let fullPrompt = "";
  if (user_prompt || system_prompt) {
    fullPrompt = system_prompt ? `【システム命令】\n${system_prompt}\n\n【指示】\n${user_prompt}` : user_prompt;
  } else if (Array.isArray(messages) && messages.length > 0) {
    fullPrompt = messages.map(m => `【${m.role}】\n${m.content}`).join('\n\n');
  } else {
    return res.status(400).json({ error: "prompt is empty" });
  }

  let thread = null;
  try {
    thread = codex.startThread(threadOptions);
    const result = await thread.run(fullPrompt);
    const outputText = result.finalResponse ? result.finalResponse.trim() : "";
    console.log(`[${new Date().toLocaleTimeString()}] ✅ 実行完了 (${outputText.length}文字)`);
    res.json(createResponse(outputText));
  } catch (error) {
    console.error(`[ERROR] 実行失敗:`, error);
    res.status(500).json({ success: false, error_msg: error.message });
  } finally {
    thread = null;
  }
};

// パスの互換性維持（既存の2つのエンドポイントを両方保持）
app.post('/api/agent/run', handleAgentRequest);
app.post('/run-agent', handleAgentRequest);

const PORT = 8000;
const server = app.listen(PORT, () => {
  console.log(`🚀 Codex Bridge Server Running on Port ${PORT} (Timeout: 15min / 900,000ms)`);
});

// Node.js サーバー全体の各種タイムアウトプロパティを15分（900,000ms）へ完全設定（欠落していた部分を完全復元）
server.timeout = 900000;            // サーバー全体のソケットタイムアウト
server.requestTimeout = 900000;     // リクエスト全体のタイムアウト (Node.js 18+)
server.keepAliveTimeout = 900000;    // Keep-Alive 接続維持時間
server.headersTimeout = 901000;      // ヘッダー読み込みタイムアウト (keepAliveより1秒長めに設定)
