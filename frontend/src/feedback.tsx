import { createContext, useCallback, useContext, useState } from 'react'
import type { ReactNode } from 'react'

type Feedback = { message: string; kind: 'success' | 'info' }
const FeedbackContext = createContext<(message: string | null, kind?: Feedback['kind']) => void>(() => {})
const CurrentFeedback = createContext<Feedback | null>(null)

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const show = useCallback((message: string | null, kind: Feedback['kind'] = 'success') => {
    setFeedback(message === null ? null : { message, kind })
  }, [])

  return <FeedbackContext.Provider value={show}>
    <CurrentFeedback.Provider value={feedback}>{children}</CurrentFeedback.Provider>
    <p role="status" aria-atomic="true" className="sr-only">{feedback?.message}</p>
  </FeedbackContext.Provider>
}

export function FeedbackNotice() {
  const feedback = useContext(CurrentFeedback)
  const showFeedback = useFeedback()
  if (!feedback) return null

  return <div className="feedback-card">
    <p aria-hidden="true" className="min-w-0 flex-1 break-words">
      <strong className={feedback.kind === 'success' ? 'block text-emerald-800' : 'block text-blue-800'}>
        {feedback.kind === 'success' ? 'Berhasil' : 'Informasi'}
      </strong>{feedback.message}
    </p>
    <button type="button" aria-label="Tutup pemberitahuan" onClick={(event) => {
      event.currentTarget.closest('main')?.focus()
      showFeedback(null)
    }}>Tutup</button>
  </div>
}

export function useFeedback() {
  return useContext(FeedbackContext)
}
