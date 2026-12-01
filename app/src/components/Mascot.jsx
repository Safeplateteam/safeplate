import React, { useEffect, useState } from 'react'
import { playClip, lineText } from '../lib/sound.js'

// Mishti — SafePlate's cartoon guide (original drawing). She speaks pre-recorded clips (see lib/sound.js).
// mood: happy | wow | laugh | sad | think | wave | listen
// clip: id from voicelines.json (bubble text comes from it unless `text` is given); then: clip to play right after
export default function Mascot({ mood = 'happy', clip, text, then, speak = true, size = 120, onEnd }) {
  const [talking, setTalking] = useState(false)
  const [bubble, setBubble] = useState(text || lineText(clip))
  useEffect(() => {
    setBubble(text || lineText(clip))
    if (!clip || !speak) { onEnd?.(); return }
    playClip(clip, {
      onStart: () => setTalking(true),
      onEnd: () => {
        setTalking(false)
        if (!then) onEnd?.()
        if (then) {
          setBubble(then.startsWith('p_') ? `This PG's personality: ${lineText(then)}!` : lineText(then))
          playClip(then, { onStart: () => setTalking(true), onEnd: () => { setTalking(false); onEnd?.() } })
        }
      },
    })
  }, [clip, text, speak]) // eslint-disable-line

  return (
    <div className={'mascot-row mood-' + mood}>
      <div className={'mascot' + (talking ? ' talking' : '')} style={{ width: size, height: size }}>
        <Face mood={mood} />
      </div>
      {bubble && <div className="bubble" key={bubble}>{bubble}</div>}
    </div>
  )
}

function Face({ mood }) {
  const eyes = {
    happy: <><ellipse cx="50" cy="56" rx="4.2" ry="5.2" /><ellipse cx="70" cy="56" rx="4.2" ry="5.2" /></>,
    wave: <><ellipse cx="50" cy="56" rx="4.2" ry="5.2" /><ellipse cx="70" cy="56" rx="4.2" ry="5.2" /></>,
    listen: <><ellipse cx="50" cy="56" rx="4.2" ry="5.2" /><ellipse cx="70" cy="56" rx="4.2" ry="5.2" /></>,
    wow: <><circle cx="50" cy="55" r="5.5" /><circle cx="70" cy="55" r="5.5" /></>,
    laugh: <><path d="M45 57 Q50 51 55 57" strokeWidth="2.6" fill="none" stroke="#2B1B12" strokeLinecap="round" /><path d="M65 57 Q70 51 75 57" strokeWidth="2.6" fill="none" stroke="#2B1B12" strokeLinecap="round" /></>,
    sad: <><ellipse cx="50" cy="58" rx="3.8" ry="4.6" /><ellipse cx="70" cy="58" rx="3.8" ry="4.6" /><path d="M44 49 L55 52 M76 49 L65 52" stroke="#2B1B12" strokeWidth="2" strokeLinecap="round" /></>,
    think: <><ellipse cx="51" cy="54" rx="4" ry="5" /><ellipse cx="71" cy="54" rx="4" ry="5" /></>,
  }[mood] || null
  const mouth = {
    happy: <path className="mouth" d="M52 70 Q60 78 68 70 Q60 74 52 70Z" fill="#B23A48" />,
    wave: <path className="mouth" d="M52 70 Q60 78 68 70 Q60 74 52 70Z" fill="#B23A48" />,
    listen: <path className="mouth" d="M55 71 Q60 74 65 71" fill="none" stroke="#B23A48" strokeWidth="2.4" strokeLinecap="round" />,
    wow: <ellipse className="mouth" cx="60" cy="73" rx="4.5" ry="5.5" fill="#B23A48" />,
    laugh: <path className="mouth" d="M49 68 Q60 84 71 68 Z" fill="#B23A48" />,
    sad: <path className="mouth" d="M53 75 Q60 69 67 75" fill="none" stroke="#B23A48" strokeWidth="2.4" strokeLinecap="round" />,
    think: <path className="mouth" d="M54 72 L66 70" fill="none" stroke="#B23A48" strokeWidth="2.4" strokeLinecap="round" />,
  }[mood]
  return (
    <svg viewBox="0 0 120 120" width="100%" height="100%" aria-label="Mishti, SafePlate guide">
      {/* hair back + two puffs */}
      <circle cx="28" cy="34" r="13" fill="#2B1B12" /><circle cx="92" cy="34" r="13" fill="#2B1B12" />
      <circle cx="28" cy="34" r="4" fill="#F59E0B" /><circle cx="92" cy="34" r="4" fill="#F59E0B" />
      <ellipse cx="60" cy="58" rx="34" ry="34" fill="#2B1B12" />
      {/* body / SafePlate tee */}
      <path d="M30 120 Q30 92 60 92 Q90 92 90 120Z" fill="#0F5132" />
      <path d="M53 104 L60 98 L67 104 V112 H53Z" fill="#fff" /><path d="M56 107 L59 110 L64 105" stroke="#0F5132" strokeWidth="1.8" fill="none" strokeLinecap="round" />
      {/* face */}
      <ellipse cx="60" cy="62" rx="27" ry="28" fill="#F6C7A1" />
      {/* fringe */}
      <path d="M33 56 Q36 32 60 31 Q84 32 87 56 Q78 44 66 42 Q62 50 52 45 Q42 46 33 56Z" fill="#2B1B12" />
      <g fill="#2B1B12">{eyes}</g>
      {['happy', 'wave', 'listen', 'wow', 'think'].includes(mood) && <><circle cx="51.5" cy="54" r="1.4" fill="#fff" /><circle cx="71.5" cy="54" r="1.4" fill="#fff" /></>}
      <ellipse cx="42" cy="67" rx="5.5" ry="3.2" fill="#F28B82" opacity=".55" /><ellipse cx="78" cy="67" rx="5.5" ry="3.2" fill="#F28B82" opacity=".55" />
      {mouth}
      {mood === 'wave' && <g className="hand"><circle cx="100" cy="86" r="8" fill="#F6C7A1" /><path d="M95 80 L93 72 M100 78 L100 70 M105 80 L107 72" stroke="#F6C7A1" strokeWidth="4" strokeLinecap="round" /></g>}
      {mood === 'listen' && <path d="M24 60 Q18 62 20 70 M96 60 Q102 62 100 70" stroke="#3B5BDB" strokeWidth="3" fill="none" strokeLinecap="round" />}
      {mood === 'think' && <circle cx="98" cy="30" r="5" fill="#fff" stroke="#98A2B3" />}
      {mood === 'sad' && <path d="M45 64 q-2 5 0 7 q2 -2 0 -7z" fill="#60A5FA" />}
    </svg>
  )
}
