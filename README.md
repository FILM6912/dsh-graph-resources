# Graph Resources

Monitor CPU, RAM, GPU, VRAM, disk activity and network traffic in the **DeepSeek Harness (DSH)** sidebar. The panel follows the workspace you’re viewing, whether it runs locally or over SSH.

[Install](#install) · [Settings](#settings) · [SSH](#ssh) · [ภาษาไทย](#thai) · [VS Code](#vs-code)

| Combined | Inspect a sample |
| :---: | :---: |
| ![Combined usage chart with separate download and upload rates](images/dsh-combined.png) | ![Hover crosshair and historical readings for the five usage lines](images/dsh-hover.png) |

Click a metric name to isolate its line. Click again to restore the other lines. Hover over the graph or focus it and use **← / →** to inspect earlier readings. Press **Esc** to dismiss the tooltip.

## Install

1. Clone this repository: `git clone https://github.com/FILM6912/dsh-graph-resources.git`.
2. In DeepSeek Harness, open **Plugins → Add plugin** and select the [dsh](./dsh) folder, not the repository root. The client is prebuilt. Keep the folder in place while the plugin is installed.
3. Find **Resources** below **Workspaces** in Standard mode or below **Explorer** in dsh-remote IDE mode. The initial view shows CPU and RAM.

## Settings

Open the gear beside **Resources**. Choose **Combined** to compare percentages on one scale, or **Stacked** to give each metric its own chart. Network rates always have a separate scale.

| Stacked | Resource settings |
| :---: | :---: |
| ![Individual CPU, RAM, GPU, VRAM, disk and network charts](images/dsh-stacked.png) | ![Layout selector, graph switches, history, auto height and save controls](images/dsh-settings.png) |

*Screenshots show the prebuilt DSH client in the Edge test harness with local Windows readings. Available metrics depend on hardware and drivers.*

- **Visible graphs:** Toggle metrics and drag the handles to reorder them, or focus a handle and press **↑ / ↓**.
- **Auto height:** Fit charts to the panel. Drag the top handle to resize the panel or double-click it to reset its height.
- **Chart:** Refresh every 1, 2 or 5 seconds. Show 30 seconds, 1 minute or 5 minutes of history. Toggle grid lines and hover tooltips independently.
- **Storage details:** Check used and free space by drive. The **Disk** graph measures the busiest physical disk’s active time, not used capacity.

**Save changes** applies one set of preferences to Local and SSH workspaces in this browser. Each workspace keeps its own sample history. Unsupported metrics disappear without clearing your selections. When upgrading, the first workspace with saved V2 preferences supplies the initial shared settings.

## SSH

Use a dsh-remote mirror under the default `remote-workspaces` directory. Configure an OpenSSH alias, verify its host key and enable noninteractive authentication. Opening a remote workspace runs a read-only sampler over SSH. If the connection fails, the panel shows **Unavailable** rather than substituting local data.

The Linux host needs Python 3 and `/proc`. NVIDIA readings require `nvidia-smi`; local Windows machines can also use GPU performance counters. Disk activity and network rates need two samples. Network totals exclude loopback traffic.

<a id="thai"></a>
## คู่มือภาษาไทย

1. หลังโคลนโปรเจกต์ เปิด **Plugins → Add plugin** แล้วเลือกโฟลเดอร์ [dsh](./dsh) ไม่ต้องบิลด์ก่อนใช้งาน และอย่าย้ายโฟลเดอร์หลังติดตั้ง
2. ดูกราฟ **Resources** ใต้ Workspaces หรือ Explorer กดเฟืองเพื่อเลือกกราฟรวม **Combined** หรือแยก **Stacked** แล้วเปิดตัวชี้วัดที่ต้องการ
3. คลิกชื่อ CPU หรือ GPU เพื่อดูเฉพาะเส้นนั้น คลิกซ้ำเพื่อกลับมาดูทุกเส้น ชี้กราฟเพื่ออ่านค่าย้อนหลัง ลากแถบด้านบนเพื่อปรับความสูง หรือดับเบิลคลิกเพื่อคืนขนาดเดิม
4. กด **Save changes** เพื่อใช้ค่าร่วมกันทุกโปรเจกต์ทั้ง Local และ SSH ในเบราว์เซอร์นี้ ประวัติกราฟยังแยกตามโปรเจกต์ ถ้าเครื่องปลายทางไม่มี GPU กราฟจะซ่อนเองโดยไม่ลบค่าที่เลือกไว้

ถ้าเห็น **Unavailable** ให้ตรวจการเชื่อมต่อ SSH ปลั๊กอินจะไม่ใช้ข้อมูลเครื่องนี้แทนเครื่องปลายทาง ดูพื้นที่ว่างแต่ละไดรฟ์ได้ที่ **Storage details** ส่วนกราฟ **Disk** แสดงเวลาที่ดิสก์กำลังทำงาน

## Development

See [architecture and testing](docs/ARCHITECTURE.md) and the [HTTP API](openapi.json). To rebuild the DSH client:

```sh
cd dsh/build
npm ci --legacy-peer-deps
node build.mjs
node --test graph.test.mjs ../metrics.test.mjs
```

With Edge installed, run `node check.mjs` for the UI smoke test. Set `TEST_MIRROR` to a trusted mirror directory to include SSH testing.

## VS Code

The VS Code extension is separate from the DSH plugin. It supports CPU and storage monitoring on Windows and Ubuntu, and multiple NVIDIA GPUs.

<details>
<summary>View VS Code screenshots</summary>

<p align="center">
  <img src="images/1.png" alt="VS Code resource monitor" />
  <img src="images/5.png" alt="VS Code graph layout" />
  <img src="images/2.png" alt="VS Code GPU monitoring" />
  <img src="images/3.png" alt="VS Code storage details" />
  <img src="images/4.png" alt="VS Code graph settings" />
</p>
</details>
