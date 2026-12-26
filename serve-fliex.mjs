import express from "express";
import {fileURLToPath} from "node:url";
const app=express();
app.use(express.static(fileURLToPath(new URL("./dist/",import.meta.url))));
app.listen(3579,"127.0.0.1",()=>console.log("Aevora development UI ready on http://127.0.0.1:3579"));
