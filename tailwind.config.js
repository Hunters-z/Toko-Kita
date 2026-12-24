const config = {
  darkMode: 'class',
  content: ['./index.html','./src/**/*.{js,jsx}'],
  theme: { extend: {
    colors: {
      // CSS variables (shadcn) — dipetakan ke token FinPoint
      border: 'hsl(var(--border))',
      input: 'hsl(var(--input))',
      ring: 'hsl(var(--ring))',
      background: 'hsl(var(--background))',
      foreground: 'hsl(var(--foreground))',
      primary: { DEFAULT: 'hsl(var(--primary))', foreground: 'hsl(var(--primary-foreground))' },
      secondary: { DEFAULT: 'hsl(var(--secondary))', foreground: 'hsl(var(--secondary-foreground))' },
      destructive: { DEFAULT: '#DC2626', foreground: '#FFFFFF' },
      muted: { DEFAULT: 'hsl(var(--muted))', foreground: 'hsl(var(--muted-foreground))' },
      accent: { DEFAULT: 'hsl(var(--accent))', foreground: 'hsl(var(--accent-foreground))' },
      popover: { DEFAULT: 'hsl(var(--popover))', foreground: 'hsl(var(--popover-foreground))' },
      card: { DEFAULT: 'hsl(var(--card))', foreground: 'hsl(var(--card-foreground))' },
      // White-blue palette: token lama dipetakan ke biru/slate (anti-monokrom)
      bg:'#F8FAFC', card2:'#F1F5F9', line:'#E2E8F0',
      ink:'#0F172A', inksoft:'#64748B', dim:'#94A3B8',
      hero:{DEFAULT:'#2563EB', soft:'#EFF6FF'},
      lime:{DEFAULT:'#16A34A', soft:'#F0FDF4'},
      gold:{DEFAULT:'#D97706', soft:'#FEF3E2'},
      coral:{DEFAULT:'#DC2626', soft:'#FEF2F2'},
      bluea:{DEFAULT:'#2563EB', soft:'#EFF6FF'},
      // alias kelas lama
      paper:'#F1F3F8', ocean:{DEFAULT:'#2563EB',ink:'#1D4ED8',deep:'#1E40AF',soft:'#EAF0FE'},
      navy:{DEFAULT:'#10131A',mid:'#1A1F2B'},
      amber:{DEFAULT:'#D97706', soft:'#FEF3E2'},
      mint:{DEFAULT:'#16A34A', soft:'#E8F7EE'},
    },
    fontFamily: { disp:['Sora','sans-serif'], display:['Sora','sans-serif'], body:['"Plus Jakarta Sans"','sans-serif'] },
    transitionTimingFunction: { DEFAULT:'cubic-bezier(0.22,1,0.36,1)', premium:'cubic-bezier(0.22,1,0.36,1)', spring:'cubic-bezier(0.34,1.56,0.64,1)' }, // motion premium: ease-out + spring tombol (src/lib/motion.js)
    boxShadow: { soft:'0 1px 4px rgba(15,23,42,.06)', pop:'0 4px 16px rgba(15,23,42,.10)' },
    borderRadius: { xl2:'20px' },
  } },
  plugins: [require('tailwindcss-animate')]
}
export default config
