# โครงสร้าง Graph Resources

## เลือกจุดแก้ไข

- **กราฟ V2** แยกจาก VS Code โดยตรง ไม่เปลี่ยนไฟล์ใน `webview-ui` เมื่อแก้เฉพาะ DSH
- **VS Code** เริ่มที่ `extension.js` และโหลดไฟล์จาก `media/dist/` ใช้ `npm run build:webview` ที่รากโครงการเมื่อมี dependencies ของ `webview-ui` แล้ว
- **DSH ฝั่งโฮสต์** เริ่มที่ `dsh/index.js` เก็บตัวอย่าง CPU, RAM, GPU และดิสก์จากเครื่องนี้ หรือใช้ `dsh/remote.js` อ่านข้อมูลจากเครื่องปลายทาง
- **DSH ฝั่งเว็บ** เริ่มที่ `dsh/build/src/entry.jsx` ซึ่งเลือก workspace และวางกราฟในแถบด้านข้าง `feed.js` แยกประวัติตาม workspace ส่วน `Monitor.jsx` จัดกลุ่มข้อมูลจาก `model.js` และ `Chart.jsx` วาด SVG ตามขนาดพื้นที่ `settings.jsx` และ `settings.css` ดูแลหน้าตั้งค่า

## บิลด์และทดสอบ DSH

รันจากรากโครงการด้วย Node.js 22 และ npm ถ้ามี dependencies อยู่แล้วให้ข้ามคำสั่ง `npm ci`

```sh
cd dsh/build
npm ci --legacy-peer-deps
node build.mjs
node --test graph.test.mjs ../metrics.test.mjs
```

`build.mjs` รวม JSX และ CSS ใน `src` เข้า `dsh/client.js` โดยใช้ React ของ DSH อย่าแก้ไฟล์ที่บิลด์แล้วโดยตรง สัญญา HTTP อยู่ใน `openapi.json` ที่รากโครงการ

ชุดทดสอบ Node ตรวจข้อมูลและรหัสโมดูลโดยไม่ต้องใช้ GPU จริง หากมี Edge ให้รัน `node check.mjs` เพื่อตรวจการวาดกราฟ การปรับขนาด และหน้าตั้งค่า ไม่ต้องตั้ง `TEST_MIRROR` สำหรับการทดสอบในเครื่อง
