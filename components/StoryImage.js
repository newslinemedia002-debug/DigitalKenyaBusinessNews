'use client'

import Image from 'next/image'
import { useEffect, useRef, useState } from 'react'
import { FALLBACK_IMAGE, remoteImageUrl } from '@/lib/site'

/**
 * Site-wide story picture.
 *
 * Publishers delete pictures, CDNs rate-limit us and some hosts stop answering
 * entirely, so every cover is loaded through here: if the intended image fails
 * the card or hero swaps to the branded alternative instead of showing a
 * broken frame or an empty space.
 */
export default function StoryImage({
  src,
  alt,
  remote = false,
  fill = false,
  width,
  height,
  sizes,
  className,
  priority = false,
  style,
}) {
  const [failed, setFailed] = useState(false)
  const ref = useRef(null)
  const usable = Boolean(src) && !failed

  // A picture that failed before hydration is an error event React never
  // heard, so check the element itself as soon as it mounts.
  useEffect(() => {
    const node = ref.current
    if (node && node.complete && node.naturalWidth === 0) setFailed(true)
  }, [src])

  // Publisher images are third-party URLs and bypass the Next image proxy.
  if (remote && usable) {
    return (
      /* eslint-disable-next-line @next/next/no-img-element */
      <img
        ref={ref}
        src={remoteImageUrl(src)}
        alt={alt || ''}
        className={className}
        style={style}
        loading={priority ? 'eager' : 'lazy'}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
      />
    )
  }

  return (
    <Image
      ref={ref}
      src={usable ? src : FALLBACK_IMAGE}
      alt={alt || ''}
      fill={fill}
      width={fill ? undefined : width}
      height={fill ? undefined : height}
      sizes={sizes}
      className={className}
      priority={priority}
      style={style}
      onError={() => setFailed(true)}
    />
  )
}
