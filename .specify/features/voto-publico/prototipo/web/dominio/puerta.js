// Cuándo se puede escanear en la entrada. Dueño único en las páginas; la base tiene la misma regla (esquema.sql)
// y el guardián [voto-puerta-unica] comprueba que digan lo mismo. No es la votación, que abre y cierra aparte (f.abre, f.cierra).
import { MINUTO } from './tiempo.js';
export const ANTES = 30, DESPUES = 20;
export const abrePuerta = f => +new Date(f.inicio) - ANTES * MINUTO;
export const cierraPuerta = f => +new Date(f.inicio) + DESPUES * MINUTO;
