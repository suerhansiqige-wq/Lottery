// 只点火：向云端 sync-draws 工作流发一次 workflow_dispatch 信号，不在本机抓取或保存任何数据。
// 供本机计划任务 LotteryIgnite-Evening（北京 21:15/21:25/21:35）调用；
// 凭据复用 git credential，不落盘明文令牌。GitHub cron 实测连续多日漏发点火种子，故加本机可靠点火。
import { execSync } from 'node:child_process';

const cred = execSync('git credential fill', { input: 'protocol=https\nhost=github.com\n\n', encoding: 'utf-8' });
const token = cred.split('\n').find(l => l.startsWith('password='))?.slice('password='.length);
if (!token) {
  console.log('git credential 无可用凭据，点火中止');
  process.exitCode = 1;
} else {
  const res = await fetch('https://api.github.com/repos/suerhansiqige-wq/Lottery/actions/workflows/sync-draws.yml/dispatches', {
    method: 'POST',
    headers: { Authorization: `token ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'lottery-ignite' },
    body: JSON.stringify({ ref: 'main' }),
  });
  console.log(`点火 HTTP ${res.status}`);
  process.exitCode = res.status === 204 ? 0 : 1;
}