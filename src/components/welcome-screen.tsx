'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { MapPin, Route } from 'lucide-react'
import styles from './welcome-screen.module.css'

export function WelcomeScreen() {
  const router = useRouter()

  useEffect(() => {
    router.prefetch('/plan')
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const timer = window.setTimeout(() => router.replace('/plan'), reducedMotion ? 1500 : 2800)
    return () => window.clearTimeout(timer)
  }, [router])

  return <main className={styles.page} aria-label="Travel buddy is getting ready">
    <section className={styles.shell}>
      <header className={styles.header}>
        <span className={styles.brand} aria-label="Travel buddy">
          <span className={styles.brandMark}><Route size={21} strokeWidth={2.5}/></span>
          <span className={styles.brandName}>travel<span> buddy</span></span>
        </span>
        <span className={styles.location}><MapPin size={15}/> Lagos, Nigeria</span>
      </header>

      <div className={styles.hero}>
        <div className={styles.copy}>
          <span className={styles.eyebrow}><i/> YOUR LAGOS TRAVEL COMPANION</span>
          <h1>Every journey starts with a better way.</h1>
          <p>A close companion to help you find your way around Lagos, one clear step at a time.</p>
          <div className={styles.loading} role="status" aria-live="polite">
            <span className={styles.loadingDot}/>
            <span>Getting your travel planner ready</span>
            <span className={styles.ellipsis} aria-hidden="true"><i/><i/><i/></span>
          </div>
        </div>

        <div className={styles.routeArt} aria-hidden="true">
          <div className={styles.ring}/><div className={styles.ringInner}/>
          <svg className={styles.routeSvg} viewBox="0 0 320 240" fill="none">
            <path className={styles.routePath} d="M48 187C86 181 69 125 121 127C161 129 160 177 205 143C240 117 224 82 274 51"/>
            <circle className={styles.routePoint} cx="48" cy="187" r="5"/>
            <circle className={styles.routePoint} cx="121" cy="127" r="5"/>
            <circle className={styles.routePoint} cx="205" cy="143" r="5"/>
            <circle className={styles.routePointEnd} cx="274" cy="51" r="6"/>
          </svg>
          <span className={`${styles.pin} ${styles.startPin}`}><MapPin size={20}/></span>
          <span className={`${styles.pin} ${styles.endPin}`}><MapPin size={20}/></span>
          <span className={styles.mapLabelStart}>YOUR START</span>
          <span className={styles.mapLabelEnd}>YOUR DESTINATION</span>
          <span className={styles.mapBadge}><Route size={19}/></span>
        </div>
      </div>

      <footer className={styles.footer}>
        <span>PUBLIC TRANSPORT <i/> DRIVING</span>
        <div className={styles.progress} aria-hidden="true"><span/></div>
      </footer>
    </section>
  </main>
}
