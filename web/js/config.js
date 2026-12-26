// Configuración del paisaje 3D. Archivo pensado para editarse a mano.

// Clave de Google Maps Platform (Map Tiles API) para la «Vista fotorrealista».
// Déjala vacía si no la usas: el botón pedirá una clave que queda guardada solo
// en ese navegador. Si la pones aquí quedará pública en GitHub Pages, así que
// restríngela en Google Cloud a tu dominio (benjajul.github.io) y a la Map Tiles API.
export const GOOGLE_MAPS_API_KEY = '';

// Imagen satelital del suelo en la «Vista realista».
// Esri World Imagery: exige mostrar la atribución y, para uso público, una cuenta
// ArcGIS (gratuita). Si tienes una clave de ArcGIS Location Platform, ponla en `token`.
export const SATELITE = {
  url: (z, x, y, token) => `https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}${token ? `?token=${token}` : ''}`,
  token: '',
  zoom: 18,
  atribucion: 'Imagen: Esri, Vantor, Earthstar Geographics y comunidad de usuarios SIG',
};
