import { useEffect, useState } from 'react'

interface WordEntry {
  meaning?: string
  example?: string
  partOfSpeech?: string
}

function firstUsefulDefinition(data: unknown): WordEntry | null {
  if (!Array.isArray(data)) return null
  for (const entry of data) {
    if (!entry || typeof entry !== 'object' || !('meanings' in entry) || !Array.isArray(entry.meanings)) continue
    for (const meaning of entry.meanings) {
      if (!meaning || typeof meaning !== 'object' || !('definitions' in meaning) || !Array.isArray(meaning.definitions)) continue
      for (const definition of meaning.definitions) {
        if (!definition || typeof definition !== 'object' || typeof definition.definition !== 'string') continue
        return {
          meaning: definition.definition,
          example: typeof definition.example === 'string' ? definition.example : undefined,
          partOfSpeech: typeof meaning.partOfSpeech === 'string' ? meaning.partOfSpeech : undefined,
        }
      }
    }
  }
  return null
}

export function WordleWordHelp({ word }: { word: string }) {
  const [opened, setOpened] = useState(false)
  const [entry, setEntry] = useState<WordEntry | null | undefined>(undefined)

  useEffect(() => {
    if (!opened || entry !== undefined) return
    const controller = new AbortController()
    void fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word.toLowerCase())}`, {
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error('No definition')
        setEntry(firstUsefulDefinition(await response.json()))
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return
        setEntry(null)
      })
    return () => controller.abort()
  }, [opened, entry, word])

  return (
    <details className="wordle-word-help" onToggle={(event) => setOpened(event.currentTarget.open)}>
      <summary>About the word: {word}</summary>
      {entry === undefined ? (
        <p className="muted small">Looking it up…</p>
      ) : entry ? (
        <div className="wordle-word-help-body">
          <p>
            {entry.partOfSpeech && <em>{entry.partOfSpeech}</em>}
            {entry.partOfSpeech && ' · '}
            {entry.meaning}
          </p>
          {entry.example && <p className="muted small">Example: “{entry.example}”</p>}
          <p className="muted small">
            Source:{' '}
            <a href={`https://dictionaryapi.dev/`} target="_blank" rel="noreferrer">Free Dictionary API</a>
            {' · '}
            <a href={`https://www.merriam-webster.com/dictionary/${encodeURIComponent(word.toLowerCase())}`} target="_blank" rel="noreferrer">
              Merriam-Webster
            </a>
          </p>
        </div>
      ) : (
        <p className="muted small">
          No short definition was available.{' '}
          <a href={`https://www.merriam-webster.com/dictionary/${encodeURIComponent(word.toLowerCase())}`} target="_blank" rel="noreferrer">
            Look it up
          </a>
        </p>
      )}
    </details>
  )
}
