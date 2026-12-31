import { useLayoutEffect, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import './NewYearBanner.css'

// Takes itself down after 15 January 2027 (India time), no deploy needed.
const ENDS_AT = Date.parse('2027-01-16T00:00:00+05:30')

const GREETINGS: [lang: string, text: string][] = [
  ['hi', 'नव वर्ष की शुभकामनाएँ'],
  ['ta', 'புத்தாண்டு வாழ்த்துக்கள்'],
  ['te', 'నూతన సంవత్సర శుభాకాంక్షలు'],
  ['bn', 'নববর্ষের শুভেচ্ছা'],
  ['mr', 'नवीन वर्षाच्या हार्दिक शुभेच्छा'],
  ['kn', 'ಹೊಸ ವರ್ಷದ ಶುಭಾಶಯಗಳು'],
  ['ml', 'പുതുവത്സരാശംസകൾ'],
  ['gu', 'નવા વર્ષની શુભકામનાઓ'],
]

// left %, top %, colour, delay in seconds
const FIREWORKS: [number, number, string, number][] = [
  [6, 45, '#ffe27a', 0],
  [21, 60, '#7df9ff', 1.3],
  [37, 35, '#ffffff', 2.4],
  [52, 65, '#ffe27a', 0.7],
  [68, 40, '#ff9ff3', 1.9],
  [82, 60, '#b8ff9f', 3],
  [94, 40, '#ffe27a', 2.1],
]

function Greetings() {
  return (
    <div className="ny-half">
      {GREETINGS.map(([lang, text]) => (
        <span key={lang} className="ny-pair">
          <span className="ny-title">Happy New Year <b>2027</b></span>
          <i className="ny-star">✦</i>
          <span lang={lang}>{text}</span>
          <i className="ny-star">✦</i>
        </span>
      ))}
    </div>
  )
}

export default function NewYearBanner() {
  const [active] = useState(() => Date.now() < ENDS_AT)
  const [paused, setPaused] = useState(false)

  // Sets --banner-h, which full-height pages and fixed elements use to make room.
  useLayoutEffect(() => {
    if (!active) return
    document.documentElement.classList.add('has-banner')
    return () => document.documentElement.classList.remove('has-banner')
  }, [active])

  if (!active) return null

  return (
    <aside className={`ny-banner ${paused ? 'ny-paused' : ''}`} aria-label="Happy New Year 2027">
      <div className="ny-colours" aria-hidden="true" />
      <div aria-hidden="true">
        {FIREWORKS.map(([left, top, color, delay]) => (
          <span
            key={left}
            className="ny-firework"
            style={{ left: `${left}%`, top: `${top}%`, color, animationDelay: `${delay}s` }}
          />
        ))}
      </div>
      <div className="ny-window" aria-hidden="true">
        {/* Two identical halves: sliding by exactly one half makes the loop seamless */}
        <div className="ny-track">
          <Greetings />
          <Greetings />
        </div>
      </div>
      <button
        onClick={() => setPaused(!paused)}
        aria-label={paused ? 'Play banner animation' : 'Pause banner animation'}
        className="ny-toggle"
      >
        {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
      </button>
    </aside>
  )
}
