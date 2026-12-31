const baseUrl = (process.env.SIT_BASE_URL || 'http://localhost:3000').replace(/\/$/, '')
const checks = [
  { path: '/', status: 200 },
  { path: '/login', status: 200 },
  { path: '/privacy', status: 200 },
  { path: '/terms', status: 200 },
  { path: '/earnings', status: 200 },
  { path: '/rewards', status: 200 },
  { path: '/api/queue', status: 401 },
  { path: '/api/account/export', status: 401 },
  { path: '/api/queue/sit-probe/download', status: 401 },
  { path: '/api/uploads/source', status: 401, method: 'POST' },
  { path: '/api/process-clip', status: 401, method: 'POST' },
  { path: '/api/cron/detect-uploads', status: 401 },
]

let failures = 0
for (const check of checks) {
  try {
    const response = await fetch(`${baseUrl}${check.path}`, {
      method: check.method || 'GET',
      headers: check.method ? { 'Content-Type': 'application/json', Origin: baseUrl } : undefined,
      body: check.method ? '{}' : undefined,
      redirect: 'manual',
    })
    const ok = response.status === check.status
    console.log(`${ok ? 'PASS' : 'FAIL'} ${check.path}: expected ${check.status}, got ${response.status}`)
    if (!ok) failures++
  } catch (error) {
    console.log(`FAIL ${check.path}: ${error instanceof Error ? error.message : 'request failed'}`)
    failures++
  }
}

if (failures) process.exitCode = 1
else console.log(`SIT smoke checks passed (${checks.length} checks). Authenticated integrations still need staging UAT.`)
