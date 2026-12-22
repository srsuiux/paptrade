export const THEME_KEY = 'papertrader.theme';
/** The landing page always opens dark; its toggle lasts only for the visit (sessionStorage). */
export const LANDING_THEME_KEY = 'papertrader.landingTheme';

/** Runs in <head> before first paint, so a saved theme never flashes. */
export const THEME_SCRIPT = `(function(){try{var l=location.pathname==="/";var p=l?sessionStorage.getItem("${LANDING_THEME_KEY}"):localStorage.getItem("${THEME_KEY}");var t=p==="light"?p:p==="system"?(matchMedia("(prefers-color-scheme: light)").matches?"light":"black"):"black";document.documentElement.setAttribute("data-theme",t)}catch(e){}})()`;
