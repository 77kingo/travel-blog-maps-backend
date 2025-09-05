
const express = require('express');
const fs = require('fs');
const path = require('path');
const http = require('http');
const cors = require('cors');
const multer = require('multer');
const bodyParser = require('body-parser');
const { Server } = require('socket.io');

const app = express();
app.use(cors());
app.use(bodyParser.json());

const POSTS = path.join(__dirname, 'posts.json');
const UPLOADS = path.join(__dirname, 'uploads');
if (!fs.existsSync(UPLOADS)) fs.mkdirSync(UPLOADS, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOADS),
  filename: (req, file, cb) => cb(null, Date.now() + '-' + file.originalname)
});
const upload = multer({ storage });

const readPosts = () => { try { return JSON.parse(fs.readFileSync(POSTS)); } catch(e){ return []; } };
const writePosts = (p) => fs.writeFileSync(POSTS, JSON.stringify(p, null, 2));

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

io.on('connection', socket => {
  console.log('socket connected', socket.id);
  socket.emit('posts', readPosts());
});

app.get('/api/posts', (req, res) => {
  const q = (req.query.q || '').toLowerCase();
  let posts = readPosts().slice().reverse();
  if (q) posts = posts.filter(p => (p.title + ' ' + p.description + ' ' + (p.location||'')).toLowerCase().includes(q));
  res.json(posts);
});

app.get('/api/posts/:id', (req, res) => {
  const posts = readPosts();
  const p = posts.find(x => x.id === req.params.id);
  if (!p) return res.status(404).json({ error: 'Not found' });
  res.json(p);
});

app.post('/api/posts', upload.single('image'), (req, res) => {
  const posts = readPosts();
  const { title, description, location, contact, author, lat, lng, tags } = req.body;
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2,8);
  const image = req.file ? ('/uploads/' + req.file.filename) : null;
  const newPost = {
    id,
    title: title || 'Untitled',
    description: description || '',
    location: location || '',
    contact: contact || '',
    author: author || 'Anonymous',
    image,
    lat: lat ? parseFloat(lat) : null,
    lng: lng ? parseFloat(lng) : null,
    tags: tags ? tags.split(',').map(t=>t.trim()).filter(Boolean) : [],
    createdAt: new Date().toISOString()
  };
  posts.push(newPost);
  writePosts(posts);
  io.emit('new_post', newPost);
  res.json(newPost);
});

app.delete('/api/posts/:id', (req, res) => {
  let posts = readPosts();
  const id = req.params.id;
  const found = posts.find(p => p.id === id);
  if (!found) return res.status(404).json({ error: 'Not found' });
  if (found.image) {
    const imgPath = path.join(__dirname, found.image.replace('/uploads/','uploads/'));
    if (fs.existsSync(imgPath)) fs.unlinkSync(imgPath);
  }
  posts = posts.filter(p => p.id !== id);
  writePosts(posts);
  io.emit('deleted_post', id);
  res.json({ success: true });
});

app.use('/uploads', express.static(UPLOADS));

const PORT = process.env.PORT || 5001;
server.listen(PORT, () => console.log('Travel Blog backend listening on', PORT));
