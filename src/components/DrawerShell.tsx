import { useEffect, useId, type ReactNode } from 'react'
import { X } from 'lucide-react'
import './DrawerShell.css'

interface DrawerShellProps {
  eyebrow: string
  title: string
  onClose: () => void
  children: ReactNode
  wide?: boolean
}

export function DrawerShell({ eyebrow, title, onClose, children, wide }: DrawerShellProps) {
  const titleId = useId()
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div
      className="drawer-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <aside
        className={`drawer ${wide ? 'drawer--wide' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <header className="drawer-head">
          <div>
            <div className="eyebrow">{eyebrow}</div>
            <h2 id={titleId} className="drawer-title serif">
              {title}
            </h2>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="关闭">
            <X size={18} />
          </button>
        </header>
        <div className="drawer-body">{children}</div>
      </aside>
    </div>
  )
}
