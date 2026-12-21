import {build} from '../../node_modules/esbuild/lib/main.js'
await build({entryPoints:['Phone.tsx'],define:{'process.env.NODE_ENV':'"production"','process.env.EXPO_PUBLIC_API_URL':'"https://bitelens-phone-test.vercel.app"','__DEV__':'false'},alias:{'expo-secure-store':'./store.js'},outfile:'assets/app.js',minify:true,bundle:true,target:'chrome100'})
