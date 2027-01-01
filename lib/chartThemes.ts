// Colour themes for /jc. Each one sits on the app's light or dark appearance and recolours the page and the chart.
import type { CSSProperties } from 'react';
import { CANVAS, type Palette, type Theme } from './theme';

export interface ChartTheme { k: string; name: string; base: Theme; up: string; dn: string; palette: Palette; vars: CSSProperties }

// background, panel, hover, border, text, muted text, accent, rising, falling, then two line colours
function make(k: string, name: string, base: Theme, [bg, panel, panel2, line, text, muted, accent, up, dn, one, two]: string[]): ChartTheme {
  const palette: Palette = { ...CANVAS[base], bg, grid: panel2, line, guide: line, muted, text, ink: text, accent, ema1: one, ema2: two, bb: accent, rsi: accent, ma: text, cross: muted, float: panel + 'f2' };
  const vars = { '--bg': bg, '--panel': panel, '--panel2': panel2, '--line': line, '--text': text, '--muted': muted, '--accent': accent, '--gold': accent, '--blue': two, '--up': up, '--dn': dn, '--float': panel + 'f5' } as CSSProperties;
  return { k, name, base, up, dn, palette, vars };
}

export const CHART_THEMES: ChartTheme[] = [
  // the app's own two, unchanged
  { k: 'black', name: 'Matt black', base: 'black', up: '#26a69a', dn: '#ef5350', palette: CANVAS.black, vars: {} },
  { k: 'light', name: 'Light', base: 'light', up: '#26a69a', dn: '#ef5350', palette: CANVAS.light, vars: {} },
  make('darkplus', 'Dark+', 'black', ['#1e1e1e', '#252526', '#2d2d30', '#3c3c3c', '#d4d4d4', '#8b8b8b', '#3794ff', '#4ec9b0', '#f14c4c', '#dcdcaa', '#569cd6']),
  make('onedark', 'One Dark', 'black', ['#282c34', '#21252b', '#2c313a', '#3e4451', '#abb2bf', '#7f848e', '#61afef', '#98c379', '#e06c75', '#e5c07b', '#56b6c2']),
  make('dracula', 'Dracula', 'black', ['#282a36', '#21222c', '#343746', '#44475a', '#f8f8f2', '#8b95c0', '#bd93f9', '#50fa7b', '#ff5555', '#f1fa8c', '#8be9fd']),
  make('monokai', 'Monokai', 'black', ['#272822', '#1e1f1c', '#3e3d32', '#49483e', '#f8f8f2', '#90908a', '#fd971f', '#a6e22e', '#f92672', '#e6db74', '#66d9ef']),
  make('nord', 'Nord', 'black', ['#2e3440', '#3b4252', '#434c5e', '#4c566a', '#eceff4', '#a3abbb', '#88c0d0', '#a3be8c', '#bf616a', '#ebcb8b', '#81a1c1']),
  make('nightowl', 'Night Owl', 'black', ['#011627', '#01111d', '#0b2942', '#1d3b53', '#d6deeb', '#7e97ac', '#82aaff', '#22da6e', '#ef5350', '#ecc48d', '#7fdbca']),
  make('tokyo', 'Tokyo Night', 'black', ['#1a1b26', '#16161e', '#292e42', '#3b4261', '#c0caf5', '#737aa2', '#7aa2f7', '#9ece6a', '#f7768e', '#e0af68', '#7dcfff']),
  make('github', 'GitHub Dark', 'black', ['#0d1117', '#161b22', '#21262d', '#30363d', '#e6edf3', '#8b949e', '#58a6ff', '#3fb950', '#f85149', '#d29922', '#79c0ff']),
  make('soldark', 'Solarized Dark', 'black', ['#002b36', '#073642', '#0d404d', '#18505e', '#b7c4c4', '#839496', '#268bd2', '#859900', '#dc322f', '#b58900', '#2aa198']),
  make('contrast', 'High Contrast', 'black', ['#000000', '#000000', '#1a1a1a', '#6f6f6f', '#ffffff', '#d0d0d0', '#ffd700', '#00e676', '#ff5252', '#ffd700', '#40c4ff']),
  make('githublight', 'GitHub Light', 'light', ['#ffffff', '#f6f8fa', '#eaeef2', '#d0d7de', '#1f2328', '#59636e', '#0969da', '#1a7f37', '#cf222e', '#9a6700', '#0550ae']),
  make('sollight', 'Solarized Light', 'light', ['#fdf6e3', '#eee8d5', '#e4ddc8', '#d6cfb9', '#3b4f56', '#657b83', '#268bd2', '#718200', '#dc322f', '#9a7400', '#1f877f']),
];

export const themeOf = (k: string) => CHART_THEMES.find(t => t.k === k);
