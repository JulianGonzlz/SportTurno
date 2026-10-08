import { app } from "./app";
import { config } from "./config";

app.listen(config.puerto, () => {
  console.log(`API de SportTurno escuchando en http://localhost:${config.puerto}`);
});
