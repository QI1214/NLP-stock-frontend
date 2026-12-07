# StockLens Frontend

使用原生 HTML/CSS/JavaScript 的暗黑金融风项目。A 股代码和公司名支持动态查找；行情仍为 Mock。资讯页聚合东方财富和巨潮资讯的公告、财经新闻与券商研报，可切换清洗前后的文本。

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
