# Radio · Guía para salir al aire

La radio suena las 24 horas con las playlists del servidor. Cuando te conectás, tu programa reemplaza a la playlist; cuando cortás, la playlist vuelve sola.

> Tu usuario y contraseña son personales: te los pasa la administración y no se comparten ni se escriben en este documento.

## Qué necesitás

- PC con Windows, conectada por cable de red si se puede.
- **[BUTT](https://danielnoethen.de/butt/)**, gratis: es el programa que transmite. Reemplaza a Oddcast.
- Opcional, para pasar música: ZaraRadio, RadioDJ o Mixxx. Usá el que ya conozcas.
- Auriculares, para que el micrófono no tome los parlantes.

## Preparar BUTT (una sola vez)

1. Abrí **Settings** y tocá **ADD** en la parte de servidores.
2. Completá con los datos de tu cuenta, que figuran en AzuraCast, en *Streamers/DJ Accounts*:

   | Campo | Valor |
   | --- | --- |
   | Type | Icecast |
   | Address | `radio.jujuy247.com.ar` |
   | Port | `8005` |
   | Icecast user | tu usuario |
   | Password | tu contraseña |
   | Icecast mountpoint | `/`, salvo que AzuraCast muestre otro |

3. En la pestaña **Audio**, elegí la entrada de sonido y dejá el códec en **MP3, 128 kbps**.

### Qué entrada elegir

- **Con consola de sonido:** la entrada de la PC donde está conectada la consola. Micrófonos y música ya llegan mezclados.
- **Sólo micrófono:** el micrófono.
- **Micrófono y música en la misma PC, sin consola:** hace falta un mezclador virtual, como [Voicemeeter](https://vb-audio.com/Voicemeeter/). En Windows, *Configuración → Sistema → Sonido → Mezclador de volumen* permite enviar ZaraRadio, RadioDJ o Mixxx a Voicemeeter. En BUTT se elige la salida de Voicemeeter. Hacelo la primera vez con alguien de la parte técnica.

## Salir al aire

1. Hablá y mirá el medidor de BUTT: que se mueva sin llegar al máximo.
2. Tocá **play** en BUTT. Los oyentes te escuchan unos 10 segundos después: no arranques con lo importante.
3. Comprobalo en el portal: la radio muestra **EN VIVO** en menos de medio minuto. Escuchás con algunos segundos de demora; es normal.
4. Al terminar, tocá **stop** en BUTT. Hay 2 o 3 segundos de silencio y vuelve la playlist.

El servidor graba los vivos. Si el programa es importante, grabá también en tu PC desde BUTT.

## Si algo falla

| Problema | Qué hacer |
| --- | --- |
| BUTT no conecta | Revisá usuario, contraseña y puerto. Fijate que no haya otra persona al aire. |
| Conecta pero no se escucha | Mirá el medidor. Si no se mueve, la entrada elegida en **Audio** no es la correcta. |
| Se cortó internet | No toques nada: BUTT reintenta solo y mientras tanto suena la playlist. El portal puede seguir mostrando EN VIVO cerca de un minuto. |
| No anda BUTT o la PC | Entrá a AzuraCast y usá **Web DJ**, que transmite el micrófono desde el navegador. |

## Automatizar (opcional)

- BUTT puede empezar a transmitir cuando detecta sonido y cortar cuando hay silencio: opciones *Start if signal is present for…* y *Stop if signal is absent for…*. Usalo sólo en una PC dedicada: cualquier sonido saldría al aire.
- Si tu reproductor guarda el tema actual en un archivo de texto, BUTT lo puede leer (pestaña **Stream**) para mostrarlo en el portal. Si no lo configurás, el portal muestra sólo tu nombre.

## Qué se puede pasar

Sólo contenido propio, música con licencia que permita **uso comercial** y artistas con autorización escrita. No sirven las licencias Creative Commons con «NC» (no comercial), porque el portal tiene publicidad. Ante la duda, no la pases y consultá.
