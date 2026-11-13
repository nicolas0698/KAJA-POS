/* Iconos de categoria.
   Portado de frontend/panel/js/main.js (inferCategoryIcon) para conservar
   exactamente el mismo criterio visual: Font Awesome, sin emojis aleatorios. */

export function inferCategoryIcon(nombre: string | null | undefined = ''): string {
  const clean = String(nombre || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();

  if (!clean) return 'fa-solid fa-tag';

  const iconMap: Array<{ keys: string[]; icon: string }> = [
    { keys: ['cafe', 'cafeteria', 'coffee', 'espresso', 'teteria', 'bebida caliente'], icon: 'fa-solid fa-mug-hot' },
    { keys: ['cerveza', 'licor', 'bar', 'cerveceria'], icon: 'fa-solid fa-beer-mug-empty' },
    { keys: ['vino'], icon: 'fa-solid fa-wine-glass' },
    { keys: ['bebida', 'gaseosa', 'jugo', 'refresco', 'energizante', 'soda'], icon: 'fa-solid fa-bottle-water' },
    { keys: ['agua'], icon: 'fa-solid fa-droplet' },
    { keys: ['lacteo', 'leche', 'queso', 'yogur', 'mantequilla'], icon: 'fa-solid fa-cheese' },
    { keys: ['pollo', 'carne', 'carniceria', 'cerdo', 'parrilla', 'pescado', 'embutido'], icon: 'fa-solid fa-drumstick-bites' },
    { keys: ['pizza'], icon: 'fa-solid fa-pizza-slice' },
    { keys: ['hamburguesa', 'sandwich', 'perro caliente'], icon: 'fa-solid fa-burger' },
    { keys: ['pan', 'panaderia', 'pasteleria', 'reposteria', 'galleta'], icon: 'fa-solid fa-bread-slice' },
    { keys: ['helado', 'postre', 'dulce', 'confiteria', 'chocolate'], icon: 'fa-solid fa-ice-cream' },
    { keys: ['comida', 'restaurante', 'alimento', 'snack', 'cocinado'], icon: 'fa-solid fa-utensils' },
    { keys: ['fruta', 'verdura', 'hortaliza', 'vegetal', 'ensalada'], icon: 'fa-solid fa-carrot' },
    { keys: ['arroz', 'grano', 'cereal', 'harina', 'pasta'], icon: 'fa-solid fa-wheat-awn' },
    { keys: ['limpieza', 'aseo', 'detergente', 'lavanderia', 'desinfectante'], icon: 'fa-solid fa-pump-soap' },
    { keys: ['higiene', 'shampoo', 'jabon', 'cuidado personal'], icon: 'fa-solid fa-soap' },
    { keys: ['papel', 'libreria', 'papeleria', 'escritorio', 'oficina', 'utiles'], icon: 'fa-solid fa-book' },
    { keys: ['electronica', 'tecnologia', 'computador', 'celular', 'audio', 'tv', 'monitor', 'informatica', 'software'], icon: 'fa-solid fa-laptop' },
    { keys: ['herramienta', 'ferreteria', 'construccion', 'tornillo'], icon: 'fa-solid fa-screwdriver-wrench' },
    { keys: ['hogar', 'muebles', 'decoracion', 'dormitorio', 'menaje'], icon: 'fa-solid fa-couch' },
    { keys: ['salud', 'medicamento', 'farmacia', 'vitamina', 'drogueria'], icon: 'fa-solid fa-pills' },
    { keys: ['juguete', 'nino', 'bebe', 'infantil'], icon: 'fa-solid fa-baby-carriage' },
    { keys: ['deporte', 'fitness', 'gym', 'gimnasio', 'bicicleta'], icon: 'fa-solid fa-dumbbell' },
    { keys: ['balon', 'futbol', 'deportivo'], icon: 'fa-solid fa-futbol' },
    { keys: ['automotriz', 'auto', 'vehiculo', 'moto', 'llanta', 'repuesto'], icon: 'fa-solid fa-car' },
    { keys: ['gasolina', 'combustible', 'aceite motor'], icon: 'fa-solid fa-gas-pump' },
    { keys: ['perfumeria', 'cosmetico', 'belleza', 'maquillaje'], icon: 'fa-solid fa-spray-can-sparkles' },
    { keys: ['animal', 'mascota', 'perro', 'gato', 'veterinaria'], icon: 'fa-solid fa-paw' },
    { keys: ['ropa', 'vestido', 'camisa', 'pantalon', 'moda', 'textil', 'confeccion'], icon: 'fa-solid fa-shirt' },
    { keys: ['calzado', 'zapato', 'tenis', 'bota'], icon: 'fa-solid fa-shoe-prints' },
    { keys: ['agricola', 'semilla', 'abono', 'plaguicida'], icon: 'fa-solid fa-seedling' },
    { keys: ['general', 'varios', 'base', 'principal', 'otros'], icon: 'fa-solid fa-box' }
  ];

  const matched = iconMap.find((entry) => entry.keys.some((key) => clean.includes(key)));
  return matched ? matched.icon : 'fa-solid fa-tag';
}

/** Indica si el valor guardado ya es una clase de Font Awesome. */
export function isFaClass(value: string | null | undefined): boolean {
  return /^fa[srlb]?\s+fa-|^fa-/.test(String(value || '').trim());
}
