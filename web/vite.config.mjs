import {defineConfig} from 'vite';
export default defineConfig({
  worker:{format:'es'},
  server:{fs:{allow:['..']},proxy:{'/api/v2':{target:process.env.LOCAL_API_ORIGIN??'http://127.0.0.1:8788'}}},
  build:{target:'es2022',license:true}
});
