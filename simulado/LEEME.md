# Datos SIMULADOS — no oficiales

Generados por `python -m pipeline.servicio` a partir de los pathways del GTFS.
Sirven **solo para cálculo de tiempos** dentro de este proyecto; no forman parte del feed oficial.

- `transfers.txt`: formato GTFS (`transfer_type=2`), `min_transfer_time` = caminata andén→andén más corta según `traversal_time`, sin margen de seguridad ni espera.
- `transbordos_detalle.csv`: el mismo tiempo, el tiempo sin escaleras (vacío si no hay ruta accesible) y la diferencia.
