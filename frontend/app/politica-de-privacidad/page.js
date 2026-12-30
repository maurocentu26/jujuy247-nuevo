import Link from 'next/link';
import { getSiteUrl } from '../../lib/site';

const TITLE = 'Política de privacidad';
const DESCRIPTION = 'Qué datos se tratan cuando leés Jujuy247, qué servicios de terceros usamos y cómo pedir información o la eliminación de tus datos.';
const EMAIL = 'bertageronimoperiodista@gmail.com';

export const metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: `${getSiteUrl()}/politica-de-privacidad` },
};

function External({ href, children }) {
  return <a href={href} target="_blank" rel="noreferrer">{children}</a>;
}

// El texto describe lo que el portal hace hoy: si se suman registro, formularios o métricas, hay que actualizarlo.
export default function PrivacyPage() {
  return (
    <main className="legal-page">
      <nav aria-label="Ruta de navegación" className="breadcrumbs"><Link href="/">Inicio</Link> / {TITLE}</nav>
      <h1>{TITLE}</h1>
      <p className="legal-updated">Última actualización: <time dateTime="2026-12-27">27 de diciembre de 2026</time></p>

      <p>Jujuy247 es un medio de noticias de San Salvador de Jujuy, Argentina. Para leerlo no hace falta registrarse ni darnos tus datos. Esta página explica qué información se trata igualmente y con quién.</p>

      <h2>Qué datos tratamos</h2>
      <ul>
        <li><strong>Al navegar.</strong> El portal no tiene cuentas de lectores ni formularios, y no guarda cookies propias en tu navegador. Los servicios que alojan el sitio (Vercel, Contabo y Cloudflare) reciben datos técnicos, como la dirección IP y el tipo de navegador, para entregar las páginas y protegerlas.</li>
        {process.env.NEXT_PUBLIC_RADIO_STREAM_URL ? <li><strong>Si escuchás la radio.</strong> Tu navegador se conecta a nuestro servidor de audio, alojado en Contabo, recién cuando tocás reproducir. El servidor registra datos técnicos, como la dirección IP, el tipo de navegador y el tiempo de escucha, para transmitir y contar oyentes.</li> : null}
        <li><strong>Si nos escribís.</strong> Cuando nos contactás por correo o por WhatsApp, usamos tu mensaje y tus datos de contacto sólo para responderte.</li>
        <li><strong>Equipo de redacción.</strong> El panel interno usa cookies de sesión y guarda preferencias y borradores en el navegador de quienes trabajan en el medio.</li>
      </ul>

      <h2>Servicios de terceros</h2>
      <ul>
        <li><strong>Publicidad de Google (AdSense).</strong> Google y sus socios pueden usar cookies e identificadores para mostrar y medir anuncios, incluso según tus visitas a este y otros sitios. Podés ver <External href="https://policies.google.com/technologies/partner-sites">cómo usa Google estos datos</External> y desactivar la publicidad personalizada en <External href="https://myadcenter.google.com/">Mi Centro de Anuncios</External>.</li>
        <li><strong>YouTube.</strong> Mostramos videos e imágenes de nuestro canal. Al cargarlos o reproducirlos, YouTube recibe datos técnicos y puede usar cookies, según la <External href="https://policies.google.com/privacy">política de privacidad de Google</External>.</li>
        <li><strong>Botones para compartir.</strong> WhatsApp, Facebook y X sólo reciben datos si tocás el botón. Desde ahí rige la política de cada servicio.</li>
      </ul>

      <h2>Nuestras publicaciones en Facebook e Instagram</h2>
      <p>La redacción usa una aplicación propia, conectada con Meta, para publicar noticias en la página de Facebook y en la cuenta de Instagram de Jujuy247 y agregar el enlace a la nota en un comentario.</p>
      <ul>
        <li>Es de uso interno: los lectores no inician sesión en ella ni le dan permisos.</li>
        <li>Guarda el texto, las imágenes, el enlace y el resultado de cada publicación nuestra.</li>
        <li>No recopila ni guarda perfiles, mensajes o comentarios de quienes nos siguen.</li>
      </ul>

      <h2>Con quién compartimos datos</h2>
      <p>No vendemos datos personales. Sólo intervienen los servicios nombrados en esta página, que pueden tratar datos fuera de la Argentina, y las autoridades cuando una norma o una orden judicial lo exige.</p>

      <h2 id="eliminar-datos">Tus derechos y cómo eliminar tus datos</h2>
      <p>Podés pedir que te informemos qué datos tuyos tenemos, que los corrijamos o que los eliminemos. Escribí a <a href={`mailto:${EMAIL}`}>{EMAIL}</a> con el asunto «Datos personales» y contanos por qué medio nos contactaste. Podemos pedirte algún dato para confirmar que sos vos.</p>
      <p>La Ley 25.326 te permite acceder a tus datos en forma gratuita a intervalos no menores a seis meses, salvo que acredites un interés legítimo. La <External href="https://www.argentina.gob.ar/aaip">Agencia de Acceso a la Información Pública</External>, órgano de control de esa ley, recibe denuncias y reclamos por su incumplimiento.</p>

      <h2>Cambios en esta política</h2>
      <p>Si cambia lo que hacemos con los datos, vamos a actualizar esta página y su fecha.</p>
    </main>
  );
}
