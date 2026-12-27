// Terapkan tema + bahasa tersimpan sebelum React dimuat (tanpa kedip).
// File terpisah supaya CSP bisa melarang script inline (script-src 'self').
try{var t=localStorage.getItem('tk_theme');if(t==='dark'||(t!=='light'&&window.matchMedia('(prefers-color-scheme: dark)').matches)){document.documentElement.classList.add('dark')}var l=localStorage.getItem('tk_lang');if(l==='en'){document.documentElement.lang='en'}}catch(e){}
