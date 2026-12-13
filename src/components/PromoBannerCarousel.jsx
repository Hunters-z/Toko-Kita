// Banner promo geser (carousel) toko online — 2026-12-13.
// Data dari pengaturan website (promoBanners, diatur di Website & Online
// Store). Hanya banner aktif + valid yang masuk ke sini (activePromoBanners);
// tanpa banner komponen tidak dirender sama sekali oleh PublicStore, jadi
// tampilan toko persis seperti sebelumnya (hero lama).
//
// Perilaku: geser otomatis 5 detik (halus, translateX), indikator titik,
// geser sentuh (swipe), tombol panah di desktop, berhenti saat
// disentuh/hover/fokus di dalam carousel atau tab tidak terlihat, dan
// menghormati prefers-reduced-motion (tanpa geser otomatis, tanpa animasi).
// Gaya mengikuti PublicStore: putih/biru-600/zinc, radius 12px.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Megaphone } from 'lucide-react';
import { isExternalBannerUrl } from '../lib/websiteSettings.js';

const AUTOPLAY_MS = 5000;
const SWIPE_MIN_PX = 40;

export default function PromoBannerCarousel({ banners, labels }) {
  const list = Array.isArray(banners) ? banners : [];
  const count = list.length;
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const touchRef = useRef(null);

  const L = {
    region: 'Banner promo',
    prev: 'Banner sebelumnya',
    next: 'Banner berikutnya',
    goTo: n => `Ke banner ${n}`,
    promo: 'Promo',
    viewPromo: 'Lihat Promo',
    ...(labels || {}),
  };

  // Indeks aman bila daftar banner berubah (mis. banner dimatikan admin).
  useEffect(() => { if (index >= count) setIndex(0); }, [count, index]);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => setReducedMotion(mq.matches);
    apply();
    mq.addEventListener?.('change', apply);
    return () => mq.removeEventListener?.('change', apply);
  }, []);

  const goTo = useCallback(i => {
    if (count === 0) return;
    setIndex(((i % count) + count) % count);
  }, [count]);

  // Geser otomatis: hanya >1 banner, tidak sedang dijeda, gerak diizinkan,
  // dan tab terlihat. Timer di-reset tiap indeks berubah (termasuk geser
  // manual) supaya banner yang baru dipilih tidak langsung terlewat.
  useEffect(() => {
    if (count <= 1 || paused || reducedMotion) return undefined;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        setIndex(i => (i + 1) % count);
      }
    }, AUTOPLAY_MS);
    return () => clearInterval(timer);
  }, [count, paused, reducedMotion, index]);

  if (count === 0) return null;
  const current = Math.min(index, count - 1);

  const onTouchStart = e => {
    setPaused(true);
    const t = e.touches?.[0];
    touchRef.current = t ? { x: t.clientX, y: t.clientY } : null;
  };
  const onTouchEnd = e => {
    const start = touchRef.current;
    touchRef.current = null;
    setPaused(false);
    const t = e.changedTouches?.[0];
    if (!start || !t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) >= SWIPE_MIN_PX && Math.abs(dx) > Math.abs(dy)) {
      goTo(current + (dx < 0 ? 1 : -1));
    }
  };

  const onKeyDown = e => {
    if (e.key === 'ArrowLeft') { e.preventDefault(); goTo(current - 1); }
    if (e.key === 'ArrowRight') { e.preventDefault(); goTo(current + 1); }
  };

  return (
    <section
      aria-roledescription="carousel"
      aria-label={L.region}
      data-testid="promo-banner-carousel"
      className="relative overflow-hidden rounded-xl border border-zinc-200/90 shadow-sm dark:border-zinc-800"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setPaused(false); }}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      onTouchCancel={() => { touchRef.current = null; setPaused(false); }}
      onKeyDown={onKeyDown}
    >
      <div
        className={`flex ${reducedMotion ? '' : 'transition-transform duration-500 ease-out'}`}
        style={{ transform: `translateX(-${current * 100}%)` }}
      >
        {list.map((banner, i) => {
          const external = isExternalBannerUrl(banner.linkUrl);
          const showButton = !!banner.linkUrl;
          return (
            <article
              key={banner.id}
              aria-roledescription="slide"
              aria-label={`${i + 1} / ${count}${banner.title ? `: ${banner.title}` : ''}`}
              aria-hidden={i !== current}
              data-testid="promo-banner-slide"
              data-active={i === current ? 'true' : 'false'}
              className="relative h-44 w-full shrink-0 overflow-hidden bg-gradient-to-br from-blue-600 via-blue-600 to-blue-800 sm:h-60 dark:from-blue-700 dark:via-blue-800 dark:to-zinc-900"
            >
              {banner.imageUrl && (
                <>
                  <img
                    src={banner.imageUrl}
                    alt=""
                    loading={i === 0 ? 'eager' : 'lazy'}
                    className="absolute inset-0 h-full w-full object-cover"
                    onError={e => { e.currentTarget.style.display = 'none'; }}
                  />
                  <div className="absolute inset-0 bg-gradient-to-r from-zinc-950/75 via-zinc-950/45 to-zinc-950/10" aria-hidden="true" />
                </>
              )}
              <div className="relative flex h-full max-w-2xl flex-col items-start justify-center gap-1.5 p-5 sm:gap-2.5 sm:p-8 sm:pl-16">
                <span className="inline-flex items-center gap-1.5 rounded-md bg-white/15 px-2.5 py-0.5 text-xs font-semibold text-white">
                  <Megaphone className="h-3.5 w-3.5" aria-hidden="true" />
                  {L.promo}
                </span>
                {banner.title && (
                  <h2 className="line-clamp-2 text-xl font-bold leading-snug tracking-tight text-white sm:text-3xl">
                    {banner.title}
                  </h2>
                )}
                {banner.subtitle && (
                  <p className="line-clamp-2 max-w-xl text-xs leading-relaxed text-blue-50 sm:text-sm">
                    {banner.subtitle}
                  </p>
                )}
                {showButton && (
                  <a
                    href={banner.linkUrl}
                    {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                    tabIndex={i === current ? 0 : -1}
                    className="mt-1 inline-flex h-9 items-center rounded-lg bg-white px-4 text-sm font-semibold text-blue-700 shadow-sm transition-colors hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-blue-600"
                  >
                    {banner.buttonText || L.viewPromo}
                  </a>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {count > 1 && (
        <>
          <button
            type="button"
            onClick={() => goTo(current - 1)}
            aria-label={L.prev}
            className="absolute left-3 top-1/2 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-zinc-700 shadow-sm transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 sm:flex dark:bg-zinc-900/90 dark:text-zinc-200 dark:hover:bg-zinc-900"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => goTo(current + 1)}
            aria-label={L.next}
            className="absolute right-3 top-1/2 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-zinc-700 shadow-sm transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 sm:flex dark:bg-zinc-900/90 dark:text-zinc-200 dark:hover:bg-zinc-900"
          >
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </button>
          <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1.5" role="tablist" aria-label={L.region}>
            {list.map((banner, i) => (
              <button
                key={banner.id}
                type="button"
                role="tab"
                aria-selected={i === current}
                aria-label={L.goTo(i + 1)}
                data-testid="promo-banner-dot"
                data-active={i === current ? 'true' : 'false'}
                onClick={() => goTo(i)}
                className={`h-2 rounded-full transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${i === current ? 'w-6 bg-white' : 'w-2 bg-white/50 hover:bg-white/80'}`}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
