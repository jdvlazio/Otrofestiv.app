// Lo que cada prueba repite en la pantalla de quien coordina: abrir una vista, contar, invitar y corregir.
export const coordina = p => {
  const B = (t, i = 0) => p.getByRole('button', { name: t, exact: true }).nth(i), calma = () => p.waitForTimeout(700), opciones = p.locator('.auth-sheet-body .lugar-opt:not(.lugar-back)');
  const ir = async v => { await p.locator('.main-nav-tab', { hasText: v }).click(); await calma(); };
  const abrirContar = async (obra = '') => { await p.getByRole('button', { name: new RegExp(`^(Contar|Cambiar) asistentes en ${obra}`) }).first().click(); await p.getByLabel(/^Asistentes en/).waitFor(); };
  // Una sala basta; si el festival tiene una sola, la pantalla no pregunta.
  const llenar = async nombre => { await B('Invitar colaborador').click(); await p.getByLabel('Nombre del colaborador').fill(nombre); if (await opciones.count()) await opciones.first().click(); };
  const invitar = async nombre => { await ir('Colaboradores'); await llenar(nombre); await B('Crear invitación').click(); await p.getByText('Que la escanee').waitFor(); };
  const elegir = async (pregunta, cual) => { await p.locator('.sheet-title', { hasText: pregunta }).waitFor(); await p.waitForTimeout(400); await (typeof cual === 'number' ? opciones.nth(cual) : opciones.filter({ hasText: cual }).first()).click(); };
  const corregir = async (quien, de, a) => { await ir('Colaboradores'); await p.getByRole('button', { name: /^Corregir una función/ }).click(); await elegir('¿Quién escaneó?', quien); await elegir('¿Qué función tenía abierta?', de); await elegir('¿A qué función entró la gente?', a); };
  return { B, calma, ir, abrirContar, llenar, invitar, elegir, corregir };
};
