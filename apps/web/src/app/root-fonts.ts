import localFont from 'next/font/local';

// Familias licenciadas y versionadas: el build no descarga Google Fonts.
export const newsreader = localFont({
  src: [
    { path: './fonts/newsreader-roman.ttf', weight: '300 400', style: 'normal' },
    { path: './fonts/newsreader-italic.ttf', weight: '300 400', style: 'italic' },
  ],
  variable: '--font-newsreader',
  display: 'swap',
});

export const interTight = localFont({
  src: './fonts/inter-tight.ttf',
  variable: '--font-inter-tight',
  weight: '400 700',
  display: 'swap',
});

export const ibmPlexSans = localFont({
  src: './fonts/ibm-plex-sans.ttf',
  variable: '--font-ibm-plex',
  weight: '400 600',
  display: 'swap',
});
