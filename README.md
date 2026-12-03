# StockLens Frontend

使用原生 HTML/CSS/JavaScript 的暗黑金融风演示项目，通过 HTTP API 获取后端 Mock 股票数据。

## 配置后端

编辑 config.js 中的 apiBaseUrl，线上填写 Railway 的 HTTPS 域名并加 /api。例如 https://your-service.up.railway.app/api 。本地留空时自动使用 http://127.0.0.1:8000/api。

## Cloudflare Pages

把本目录内容放在前端仓库根目录，连接 Pages 的 Git 部署：Framework None，Build command exit 0，Build output directory .，Root directory 默认根目录。

## 本地启动

```sh
python -m http.server 5173 --bind 127.0.0.1
```

打开 http://localhost:5173，并同时运行后端服务。

后端仓库：https://github.com/QI1214/NLP-stock-backend
