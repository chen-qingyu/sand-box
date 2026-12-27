import { useState } from 'react'
import { FileText } from 'lucide-react'
import { apiPost, ApiError } from '../api/client'
import { useAuthStore } from '../store/auth'
import './ReportExportButton.css'

interface ReportResponse {
  data: { id: string; sha256: string; createdAt: string; printUrl: string }
}

export function ReportExportButton({ missionId }: { missionId: string }) {
  const canExport = useAuthStore((state) => state.principal?.permissions.includes('reports:create') ?? false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<ReportResponse['data'] | null>(null)

  if (!canExport) return null

  const generate = async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    setResult(null)
    try {
      const response = await apiPost<ReportResponse>(`/api/v1/missions/${encodeURIComponent(missionId)}/reports`, {})
      setResult(response.data)
    } catch (failure) {
      setError(failure instanceof ApiError || failure instanceof Error ? failure.message : '汇报摘要生成失败')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="report-export">
      <button className="report-export-btn" onClick={() => void generate()} disabled={busy}>
        <FileText size={14} />
        {busy ? '正在生成…' : '生成汇报摘要'}
      </button>
      {result && (
        <div className="report-export-result" role="status">
          已生成不可变快照 ·
          <a href={result.printUrl} target="_blank" rel="noreferrer">
            打开 / 打印汇报摘要
          </a>
          <span className="mono" title={result.sha256}>校验 {result.sha256.slice(0, 12)}…</span>
        </div>
      )}
      {error && <div className="report-export-error" role="alert">{error}</div>}
    </div>
  )
}
