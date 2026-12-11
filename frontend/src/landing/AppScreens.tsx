import { useState } from 'react';

/* =========================================================================
   PANTALLAS REALES DE LA APP KAJA (Screenshots interactivos en React/SVG)
   Renderizan la interfaz real de KAJA con datos vivos, tipografías y micro-estados,
   sin depender de archivos webp externos que no existan en disco.
   ========================================================================= */

export function DashboardScreen() {
  const [selectedDay, setSelectedDay] = useState(4); // Viernes por defecto

  const dias = [
    { dia: 'Lun', ventas: 1.85, monto: '$1.850.000', facturas: 32 },
    { dia: 'Mar', ventas: 2.40, monto: '$2.400.000', facturas: 41 },
    { dia: 'Mie', ventas: 2.10, monto: '$2.100.000', facturas: 36 },
    { dia: 'Jue', ventas: 2.95, monto: '$2.950.000', facturas: 48 },
    { dia: 'Vie', ventas: 3.84, monto: '$3.840.500', facturas: 64 },
    { dia: 'Sab', ventas: 4.20, monto: '$4.200.000', facturas: 72 },
    { dia: 'Dom', ventas: 1.60, monto: '$1.600.000', facturas: 26 },
  ];

  return (
    <div className="h-full w-full bg-[#071322] p-3 sm:p-5 text-slate-100 font-sans select-none overflow-hidden flex flex-col justify-between">
      {/* Topbar mini */}
      <div className="flex items-center justify-between border-b border-slate-800/80 pb-2.5">
        <div className="flex items-center gap-2">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-kaja-blue/15 text-kaja-blue text-xs border border-kaja-blue/30 font-bold">
            <i className="fa-solid fa-chart-pie" />
          </span>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-white tracking-tight">Dashboard General</span>
              <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-1.5 py-0.2 text-[9px] font-bold text-emerald-400">
                ● En vivo
              </span>
            </div>
            <p className="text-[10px] text-slate-400 hidden sm:block">Distribuidora La 14 S.A.S. - NIT 901.442.890-1</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="rounded-lg border border-slate-800 bg-slate-900/80 px-2 py-1 text-[10px] font-semibold text-slate-300">
            <i className="fa-regular fa-calendar text-kaja-blue mr-1" /> Últimos 30 días
          </span>
          <span className="rounded-lg bg-kaja-yellow/20 border border-kaja-yellow/40 px-2 py-0.5 text-[10px] font-bold text-kaja-yellow">
            Plan PRO
          </span>
        </div>
      </div>

      {/* 4 Mini KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 my-2.5">
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-2.5 border-t-2 border-t-kaja-blue">
          <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Ventas hoy</span>
          <div className="text-base sm:text-lg font-black text-white mt-0.5">$3.840.500</div>
          <span className="inline-flex items-center gap-1 text-[9px] font-bold text-emerald-400 mt-0.5">
            <i className="fa-solid fa-arrow-trend-up" /> +18.4% vs ayer
          </span>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-2.5 border-t-2 border-t-kaja-yellow">
          <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Facturas</span>
          <div className="text-base sm:text-lg font-black text-white mt-0.5">142</div>
          <span className="inline-flex items-center gap-1 text-[9px] font-bold text-emerald-400 mt-0.5">
            <i className="fa-solid fa-arrow-trend-up" /> +8.2%
          </span>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-2.5 border-t-2 border-t-emerald-400">
          <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Utilidad estimada</span>
          <div className="text-base sm:text-lg font-black text-white mt-0.5">$1.280.000</div>
          <span className="inline-flex items-center gap-1 text-[9px] font-bold text-slate-400 mt-0.5">
            Margen 33.3%
          </span>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-2.5 border-t-2 border-t-rose-400">
          <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Stock crítico</span>
          <div className="text-base sm:text-lg font-black text-rose-300 mt-0.5">3 productos</div>
          <span className="inline-flex items-center gap-1 text-[9px] font-bold text-rose-400 mt-0.5">
            <i className="fa-solid fa-triangle-exclamation" /> Revisar stock
          </span>
        </div>
      </div>

      {/* Main Chart Simulation & Mini Feed */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 flex-1 min-h-[140px]">
        {/* Gráfico de barras interactivo */}
        <div className="md:col-span-2 rounded-xl border border-slate-800/90 bg-slate-900/40 p-3 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs mb-2">
            <div>
              <span className="font-bold text-white text-xs">Ventas por día de la semana</span>
              <p className="text-[10px] text-slate-400">Selecciona un día para ver detalle</p>
            </div>
            <div className="text-right">
              <span className="text-xs font-black text-kaja-yellow">{dias[selectedDay].monto}</span>
              <span className="block text-[9px] text-slate-400">{dias[selectedDay].facturas} facturas</span>
            </div>
          </div>

          {/* Barras SVG simuladas */}
          <div className="flex items-end justify-between gap-1.5 sm:gap-2.5 h-24 pt-2 border-b border-slate-800">
            {dias.map((d, index) => {
              const active = index === selectedDay;
              const heightPct = (d.ventas / 4.5) * 100;
              return (
                <button
                  key={d.dia}
                  type="button"
                  onClick={() => setSelectedDay(index)}
                  className="flex-1 flex flex-col items-center gap-1.5 group cursor-pointer focus:outline-none"
                >
                  <div className="w-full relative flex items-end justify-center h-20">
                    <div
                      style={{ height: `${heightPct}%` }}
                      className={`w-full max-w-[28px] rounded-t-md transition-all duration-300 ${
                        active
                          ? 'bg-gradient-to-t from-kaja-blue via-sky-400 to-kaja-yellow shadow-[0_0_12px_rgba(56,189,248,0.5)]'
                          : 'bg-slate-700/60 group-hover:bg-slate-600'
                      }`}
                    />
                  </div>
                  <span className={`text-[10px] font-bold ${active ? 'text-kaja-yellow' : 'text-slate-400'}`}>
                    {d.dia}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Mini Feed de Ventas Recientes */}
        <div className="rounded-xl border border-slate-800/90 bg-slate-900/40 p-3 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="font-bold text-white">Ventas recientes</span>
            <span className="text-[9px] text-kaja-blue font-bold">Ver POS</span>
          </div>

          <div className="space-y-1.5 overflow-hidden">
            {[
              { id: 'FAC-1082', cliente: 'Cliente Mostrador', valor: '$48.500', hora: '18:39', metodo: 'Nequi' },
              { id: 'FAC-1081', cliente: 'Tienda San Mateo', valor: '$184.000', hora: '18:24', metodo: 'Efectivo' },
              { id: 'FAC-1080', cliente: 'María C. Gómez', valor: '$22.000', hora: '18:10', metodo: 'Daviplata' },
            ].map((v) => (
              <div key={v.id} className="flex items-center justify-between p-1.5 rounded-lg bg-slate-950/60 border border-slate-800/70 text-[10px]">
                <div>
                  <strong className="text-white block font-mono">{v.id}</strong>
                  <span className="text-slate-400 text-[9px]">{v.cliente}</span>
                </div>
                <div className="text-right">
                  <span className="font-bold text-emerald-400 block">{v.valor}</span>
                  <span className="text-slate-500 text-[9px]">{v.metodo} - {v.hora}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function PosScreen() {
  const [items, setItems] = useState([
    { id: 1, nombre: 'Arroz Diana Especial 1kg', precio: 4500, cant: 2, stock: 45 },
    { id: 2, nombre: 'Aceite Premier Girasol 1L', precio: 12800, cant: 1, stock: 18 },
  ]);
  const [metodo, setMetodo] = useState('EFECTIVO');

  const subtotal = items.reduce((s, i) => s + i.precio * i.cant, 0);
  const iva = Math.round(subtotal * 0.19);
  const total = subtotal + iva;

  const agregarProducto = (nombre: string, precio: number, stock: number) => {
    setItems((prev) => {
      const existe = prev.find((i) => i.nombre === nombre);
      if (existe) {
        return prev.map((i) => (i.nombre === nombre ? { ...i, cant: i.cant + 1 } : i));
      }
      return [...prev, { id: Date.now(), nombre, precio, cant: 1, stock }];
    });
  };

  return (
    <div className="h-full w-full bg-[#071322] p-3 sm:p-5 text-slate-100 font-sans select-none overflow-hidden flex flex-col justify-between">
      {/* Top bar POS */}
      <div className="flex items-center justify-between border-b border-slate-800/80 pb-2.5">
        <div className="flex items-center gap-2">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-kaja-yellow/15 text-kaja-yellow text-xs border border-kaja-yellow/30 font-bold">
            <i className="fa-solid fa-cash-register" />
          </span>
          <div>
            <span className="text-xs font-bold text-white tracking-tight">Punto de Venta (POS)</span>
            <p className="text-[10px] text-slate-400">Cajero: Juan V. - Turno Abierto (Caja #1)</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="rounded-md bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-bold text-emerald-400">
            Scanner Activo (Enter)
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 my-2.5 flex-1 min-h-[160px]">
        {/* Catálogo rápido de productos */}
        <div className="sm:col-span-7 flex flex-col justify-between">
          <div className="relative mb-2">
            <input
              type="text"
              readOnly
              value="Buscador rápido / Escáner de código de barras"
              className="w-full rounded-lg border border-slate-700 bg-slate-950/80 px-2.5 py-1 text-[11px] text-slate-400 font-mono"
            />
            <i className="fa-solid fa-barcode absolute right-2.5 top-1.5 text-slate-500 text-xs" />
          </div>

          <div className="grid grid-cols-2 gap-1.5 flex-1">
            {[
              { nombre: 'Café Sello Rojo 500g', precio: 15400, stock: 24, cat: 'Abarrotes' },
              { nombre: 'Leche Entera Colanta 1L', precio: 4200, stock: 50, cat: 'Lácteos' },
              { nombre: 'Atún Van Camps 160g', precio: 8900, stock: 12, cat: 'Enlatados' },
              { nombre: 'Detergente Ariel 1kg', precio: 11200, stock: 16, cat: 'Aseo' },
            ].map((p) => (
              <button
                key={p.nombre}
                type="button"
                onClick={() => agregarProducto(p.nombre, p.precio, p.stock)}
                className="rounded-lg border border-slate-800 bg-slate-900/60 p-2 text-left hover:border-kaja-blue/50 transition-all group flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between text-[9px] text-slate-400">
                    <span>{p.cat}</span>
                    <span className="text-emerald-400 font-bold">Stock {p.stock}</span>
                  </div>
                  <strong className="text-[11px] text-white block mt-0.5 truncate group-hover:text-kaja-blue transition-colors">
                    {p.nombre}
                  </strong>
                </div>
                <div className="flex items-center justify-between mt-1 pt-1 border-t border-slate-800/60">
                  <span className="text-xs font-black text-kaja-yellow">${p.precio.toLocaleString('es-CO')}</span>
                  <span className="text-[9px] font-bold text-kaja-blue group-hover:translate-x-0.5 transition-transform">+ Agregar</span>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Carrito y Total */}
        <div className="sm:col-span-5 rounded-xl border border-slate-800/90 bg-slate-950/80 p-2.5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-[11px] border-b border-slate-800 pb-1.5 mb-1.5">
              <span className="font-bold text-white">Carrito ({items.length} productos)</span>
              <span className="text-[9px] text-slate-500">Ticket #00492</span>
            </div>

            <div className="space-y-1 max-h-[75px] overflow-y-auto">
              {items.map((i) => (
                <div key={i.nombre} className="flex items-center justify-between text-[10px] py-0.5 border-b border-slate-900">
                  <div className="truncate max-w-[110px]">
                    <span className="font-semibold text-slate-200 block truncate">{i.nombre}</span>
                    <span className="text-[9px] text-slate-400">{i.cant} x ${i.precio.toLocaleString('es-CO')}</span>
                  </div>
                  <strong className="text-white font-mono text-[11px]">${(i.precio * i.cant).toLocaleString('es-CO')}</strong>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-2 border-t border-slate-800 pt-2">
            <div className="flex justify-between text-[10px] text-slate-400">
              <span>Subtotal</span>
              <span>${subtotal.toLocaleString('es-CO')}</span>
            </div>
            <div className="flex justify-between text-[10px] text-slate-400">
              <span>IVA seleccionable</span>
              <span>${iva.toLocaleString('es-CO')}</span>
            </div>

            <div className="flex items-baseline justify-between mt-1 pt-1 border-t border-slate-800">
              <span className="text-xs font-bold text-kaja-yellow">TOTAL A PAGAR</span>
              <span className="text-xl sm:text-2xl font-black text-white font-mono drop-shadow-[0_2px_8px_rgba(250,204,21,0.35)]">
                ${total.toLocaleString('es-CO')}
              </span>
            </div>

            {/* Selector medios de pago */}
            <div className="grid grid-cols-4 gap-1 mt-2">
              {['EFECTIVO', 'NEQUI', 'DAVIPLATA', 'TARJETA', 'BANCOLOMBIA'].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMetodo(m)}
                  className={`py-1 text-[8px] font-bold rounded border transition-all ${
                    metodo === m
                      ? 'border-kaja-yellow bg-kaja-yellow text-slate-950 shadow-sm'
                      : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-white'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

            <button
              type="button"
              className="mt-2 w-full rounded-lg bg-emerald-500 py-1.5 text-center text-xs font-black text-slate-950 hover:bg-emerald-400 transition-colors shadow-[0_4px_12px_rgba(16,185,129,0.3)]"
            >
              <i className="fa-solid fa-receipt mr-1" /> FACTURAR E IMPRIMIR
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function InventoryScreen() {
  const [filtro, setFiltro] = useState('TODOS');

  const productos = [
    { codigo: 'AB-101', nombre: 'Arroz Diana Especial 1kg', cat: 'Abarrotes', stock: 142, min: 20, precio: 4500, margen: '28%' },
    { codigo: 'AB-102', nombre: 'Aceite Gourmet 500ml', cat: 'Abarrotes', stock: 6, min: 15, precio: 11900, margen: '35%' },
    { codigo: 'AS-201', nombre: 'Jabón Rey Barra 300g', cat: 'Aseo', stock: 58, min: 25, precio: 2800, margen: '40%' },
    { codigo: 'LA-301', nombre: 'Leche Entera Colanta 1L', cat: 'Lácteos', stock: 95, min: 30, precio: 3900, margen: '22%' },
  ];

  const filtrados = filtro === 'TODOS'
    ? productos
    : filtro === 'CRITICO'
      ? productos.filter((p) => p.stock <= p.min)
      : productos.filter((p) => p.cat.toUpperCase() === filtro);

  return (
    <div className="h-full w-full bg-[#071322] p-3 sm:p-5 text-slate-100 font-sans select-none overflow-hidden flex flex-col justify-between">
      {/* Top bar Inventario */}
      <div className="flex items-center justify-between border-b border-slate-800/80 pb-2.5">
        <div className="flex items-center gap-2">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-kaja-blue/15 text-kaja-blue text-xs border border-kaja-blue/30 font-bold">
            <i className="fa-solid fa-boxes-stacked" />
          </span>
          <div>
            <span className="text-xs font-bold text-white tracking-tight">Catálogo de Inventario</span>
            <p className="text-[10px] text-slate-400">Total: 4 productos mostrados - Stock global: 301 unidades</p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="rounded-lg border border-slate-700 bg-slate-900/80 px-2 py-1 text-[10px] font-bold text-slate-200">
            <i className="fa-solid fa-file-excel text-emerald-400 mr-1" /> Importar Excel
          </span>
          <span className="rounded-lg bg-kaja-yellow px-2 py-1 text-[10px] font-black text-slate-950">
            + Nuevo
          </span>
        </div>
      </div>

      {/* Filtros rápidos */}
      <div className="flex items-center gap-1.5 my-2 overflow-x-auto text-[10px]">
        {['TODOS', 'CRITICO', 'ABARROTES', 'ASEO', 'LÁCTEOS'].map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFiltro(f)}
            className={`px-2.5 py-0.5 rounded-full font-bold transition-all ${
              filtro === f
                ? 'bg-kaja-blue text-slate-950 shadow-sm'
                : 'border border-slate-800 bg-slate-900/60 text-slate-400 hover:text-white'
            }`}
          >
            {f === 'CRITICO' ? '⚠️ Stock crítico (1)' : f}
          </button>
        ))}
      </div>

      {/* Tabla de Productos */}
      <div className="rounded-xl border border-slate-800 bg-slate-950/70 overflow-hidden flex-1 min-h-[140px]">
        <table className="w-full text-left text-[10px]">
          <thead className="bg-slate-900/90 text-slate-400 border-b border-slate-800">
            <tr>
              <th className="p-2 font-bold">Código</th>
              <th className="p-2 font-bold">Producto</th>
              <th className="p-2 font-bold">Categoría</th>
              <th className="p-2 font-bold text-center">Nivel Stock</th>
              <th className="p-2 font-bold text-right">Precio Venta</th>
              <th className="p-2 font-bold text-center">Estado</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {filtrados.map((p) => {
              const esCritico = p.stock <= p.min;
              const pct = Math.min(100, Math.round((p.stock / 150) * 100));
              return (
                <tr key={p.codigo} className="hover:bg-slate-900/40 transition-colors">
                  <td className="p-2 font-mono text-slate-400">{p.codigo}</td>
                  <td className="p-2 font-bold text-white">{p.nombre}</td>
                  <td className="p-2 text-slate-300">{p.cat}</td>
                  <td className="p-2 text-center">
                    <div className="w-24 mx-auto">
                      <div className="flex justify-between text-[9px] mb-0.5">
                        <span className="font-bold text-white">{p.stock} un</span>
                        <span className="text-slate-500">Mín {p.min}</span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                        <div
                          style={{ width: `${pct}%` }}
                          className={`h-full rounded-full ${esCritico ? 'bg-rose-500' : pct > 50 ? 'bg-emerald-400' : 'bg-kaja-yellow'}`}
                        />
                      </div>
                    </div>
                  </td>
                  <td className="p-2 text-right font-black text-kaja-yellow font-mono">${p.precio.toLocaleString('es-CO')}</td>
                  <td className="p-2 text-center">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[8px] font-black uppercase ${
                        esCritico
                          ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                          : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                      }`}
                    >
                      {esCritico ? 'Crítico' : 'Óptimo'}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function InvoiceScreen() {
  return (
    <div className="h-full w-full bg-[#071322] p-3 sm:p-5 text-slate-100 font-sans select-none overflow-hidden flex flex-col justify-between items-center">
      {/* Ticket Térmico DIAN Realista */}
      <div className="w-full max-w-md rounded-xl border border-kaja-yellow/40 bg-slate-950 p-4 shadow-[0_8px_30px_rgba(250,204,21,0.12)] relative overflow-hidden">
        {/* Marca de agua / sello DIAN */}
        <div className="absolute right-4 top-16 -rotate-12 rounded-lg border-2 border-emerald-400/80 px-2.5 py-1 text-center opacity-85 pointer-events-none">
          <span className="text-[10px] font-black tracking-widest text-emerald-400 block">DIAN VALIDADA</span>
          <span className="text-[8px] text-emerald-300 block font-mono">FE-2024-00892</span>
        </div>

        {/* Encabezado */}
        <div className="text-center border-b border-slate-800 pb-2.5">
          <h4 className="text-xs font-black tracking-wider text-white">DISTRIBUIDORA KAJA S.A.S.</h4>
          <p className="text-[9px] text-slate-400">NIT: 901.332.110-8 - Régimen Común</p>
          <p className="text-[9px] text-slate-400">Cra 7 # 45-20, Bogotá - Tel: 321 377 5435</p>
          <p className="text-[8px] text-slate-500 mt-1">Resolución DIAN No. 18760000001 del 2024-01-15 (Prefijo FE)</p>
        </div>

        {/* Datos Venta */}
        <div className="flex justify-between text-[9px] text-slate-300 py-2 border-b border-slate-800">
          <div>
            <span><b>Factura:</b> FE-00892</span><br />
            <span><b>Fecha:</b> 17/11/2026 18:42</span>
          </div>
          <div className="text-right">
            <span><b>Cajero:</b> Juan Villalba</span><br />
            <span><b>Pago:</b> Nequi (Aprobado)</span>
          </div>
        </div>

        {/* Lista de ítems */}
        <div className="py-2 text-[10px] space-y-1 border-b border-slate-800 font-mono">
          <div className="flex justify-between text-slate-400 text-[8px] uppercase">
            <span>Cant / Descripción</span>
            <span>Subtotal</span>
          </div>
          <div className="flex justify-between text-slate-200">
            <span>2x Arroz Diana 1kg</span>
            <span>$9.000</span>
          </div>
          <div className="flex justify-between text-slate-200">
            <span>1x Aceite Premier 1L</span>
            <span>$12.800</span>
          </div>
          <div className="flex justify-between text-slate-200">
            <span>1x Café Sello Rojo 500g</span>
            <span>$15.400</span>
          </div>
        </div>

        {/* Totales */}
        <div className="pt-2 text-[10px] space-y-0.5">
          <div className="flex justify-between text-slate-400">
            <span>Subtotal sin IVA:</span>
            <span>$31.260</span>
          </div>
          <div className="flex justify-between text-slate-400">
            <span>IVA discriminado (19%):</span>
            <span>$5.940</span>
          </div>
          <div className="flex justify-between text-xs font-black text-white pt-1 border-t border-slate-800">
            <span className="text-kaja-yellow">TOTAL PAGADO:</span>
            <span className="text-kaja-yellow font-mono text-sm">$37.200</span>
          </div>
        </div>

        {/* CUFE simulado */}
        <div className="mt-2.5 pt-2 border-t border-dashed border-slate-800 text-center">
          <span className="text-[8px] font-mono text-slate-500 block truncate">
            CUFE: 3a9f7e8b91c2049d5a7b8e1f0c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d
          </span>
          <div className="flex justify-center items-center gap-1 mt-1">
            <span className="text-[9px] font-bold text-slate-400">
              <i className="fa-solid fa-qrcode mr-1 text-kaja-blue" /> Código QR Fiscal Generado
            </span>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 mt-2">
        <button type="button" className="rounded-lg bg-kaja-yellow px-3 py-1 text-xs font-bold text-slate-950 flex items-center gap-1.5 hover:bg-kaja-yellow-strong">
          <i className="fa-solid fa-print" /> Imprimir Ticket Térmico
        </button>
        <button type="button" className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1 text-xs font-bold text-slate-300 hover:text-white flex items-center gap-1.5">
          <i className="fa-brands fa-whatsapp text-emerald-400" /> Enviar por WhatsApp
        </button>
      </div>
    </div>
  );
}
