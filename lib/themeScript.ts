export const THEME_KEY = 'papertrader.theme';

/** Runs in <head> before first paint, so a saved theme never flashes. */
export const THEME_SCRIPT = `(function(){try{var p=localStorage.getItem("${THEME_KEY}");var t=p==="light"?p:p==="system"?(matchMedia("(prefers-color-scheme: light)").matches?"light":"black"):"black";document.documentElement.setAttribute("data-theme",t)}catch(e){}})()`;
