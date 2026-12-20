const api = require('../../utils/api');

const MAX_IMAGES = 9;
const MAX_TAGS = 3;
const MIN_TITLE_LENGTH = 4;
const MAX_TITLE_LENGTH = 40;
const MIN_CONTENT_LENGTH = 5;
const MAX_CONTENT_LENGTH = 800;

Page({
  data: {
    title: '',
    content: '',
    titleLength: 0,
    contentLength: 0,
    minTitleLength: MIN_TITLE_LENGTH,
    maxTitleLength: MAX_TITLE_LENGTH,
    minContentLength: MIN_CONTENT_LENGTH,
    maxContentLength: MAX_CONTENT_LENGTH,
    images: [],      // [{ path }]
    selectedTags: [],
    tagList: [],     // [{ name, on }]，WXML 不能调 indexOf，选中态提前算好

    anonymous: false,
    isPrivate: false,
    commentsClosed: false,

    submitting: false,
    maxImages: MAX_IMAGES,
    maxTags: MAX_TAGS
  },

  onLoad() {
    this.setData({
      tagList: api.TAGS.map((name) => ({ name: name, on: false }))
    });
  },

  /* ---------------- 输入 ---------------- */

  onTitleInput(e) {
    const title = e.detail.value;
    this.setData({ title, titleLength: title.trim().length });
  },

  onContentInput(e) {
    const content = e.detail.value;
    this.setData({ content, contentLength: content.trim().length });
  },

  /* ---------------- 图片 ---------------- */

  chooseImage() {
    const remain = MAX_IMAGES - this.data.images.length;
    if (remain <= 0) {
      wx.showToast({ title: '最多 ' + MAX_IMAGES + ' 张', icon: 'none' });
      return;
    }

    wx.chooseMedia({
      count: remain,
      mediaType: ['image'],
      sizeType: ['compressed'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const files = res.tempFiles || [];
        const images = this.data.images.concat(
          files.map((f) => ({ path: f.tempFilePath }))
        );
        this.setData({ images: images });
      }
    });
  },

  previewImage(e) {
    const index = e.currentTarget.dataset.index;
    wx.previewImage({
      current: this.data.images[index].path,
      urls: this.data.images.map((i) => i.path)
    });
  },

  removeImage(e) {
    const index = e.currentTarget.dataset.index;
    const images = this.data.images.slice();
    images.splice(index, 1);
    this.setData({ images: images });
  },

  /* ---------------- 标签 ---------------- */

  onTagToggle(e) {
    const tag = e.currentTarget.dataset.tag;
    const selected = this.data.selectedTags.slice();
    const idx = selected.indexOf(tag);

    if (idx >= 0) {
      selected.splice(idx, 1);
    } else {
      if (selected.length >= MAX_TAGS) {
        wx.showToast({ title: '最多选 ' + MAX_TAGS + ' 个标签', icon: 'none' });
        return;
      }
      selected.push(tag);
    }

    this.setData({
      selectedTags: selected,
      tagList: this.data.tagList.map((t) =>
        Object.assign({}, t, { on: selected.indexOf(t.name) >= 0 })
      )
    });
  },

  /* ---------------- 开关 ---------------- */

  onSwitch(e) {
    const field = e.currentTarget.dataset.field;
    const value = e.detail.value;
    this.setData({ [field]: value });
  },

  /* ---------------- 发布 ---------------- */

  submit() {
    const title = this.data.title.trim();
    const content = this.data.content.trim();

    if (title.length < MIN_TITLE_LENGTH) {
      wx.showToast({ title: '标题至少 ' + MIN_TITLE_LENGTH + ' 个字', icon: 'none' });
      return;
    }
    if (content.length < MIN_CONTENT_LENGTH) {
      wx.showToast({ title: '正文至少 ' + MIN_CONTENT_LENGTH + ' 个字', icon: 'none' });
      return;
    }
    if (this.data.submitting) return;

    this.setData({ submitting: true });
    wx.showLoading({ title: '发布中…', mask: true });

    this.uploadImages()
      .then((images) => {
        return api.createPost({
          title: title,
          content: content,
          tags: this.data.selectedTags,
          images: images,
          anonymous: this.data.anonymous,
          isPrivate: this.data.isPrivate,
          commentsClosed: this.data.commentsClosed
        });
      })
      .then((created) => {
        wx.hideLoading();
        getApp().globalData.postsDirty = true;
        if (created && created.pendingSync) {
          wx.showToast({ title: '已离线保存，联网自动同步', icon: 'none', duration: 1800 });
          setTimeout(() => wx.navigateBack(), 1200);
        } else {
          wx.showToast({ title: '发布成功', icon: 'success' });
          setTimeout(() => wx.navigateBack(), 700);
        }
      })
      .catch((err) => {
        wx.hideLoading();
        console.error('[post-create] 发布失败', err);
        this.setData({ submitting: false });
        const msg =
          err && (err.code === 400 || err.code === 403 || err.code === 429) && err.message
            ? err.message
            : '发布失败，请重试';
        wx.showToast({ title: msg, icon: 'none', duration: 2200 });
      });
  },

  /**
   * 图片处理：
   *  - 云端模式：上传到云存储，拿到 fileID 存进数据库（别人手机才看得到）
   *  - 本地模式：用 saveFile 存到小程序本地目录（只有本机能看到）
   *
   * 注意：这里必须等 api.boot() 跑完再判断模式。
   * 之前直接用 api.getMode()，刚启动时可能还是 'unknown'，
   * 结果图片被当成本地文件保存，发出去的帖子别人手机上就是一片空白。
   */
  uploadImages() {
    const list = this.data.images;
    if (!list.length) return Promise.resolve([]);

    return api.boot().then((mode) => {
      if (mode === 'cloud') return this.uploadToCloud(list);
      return this.saveToLocal(list);
    });
  },

  uploadToCloud(list) {
    const tasks = list.map((img, i) => {
      const ext = (img.path.match(/\.(\w+)$/) || [, 'jpg'])[1];
      return wx.cloud
        .uploadFile({
          cloudPath: 'posts/' + Date.now() + '_' + i + '.' + ext,
          filePath: img.path
        })
        .then((res) => ({ url: res.fileID }))
        .catch((err) => {
          console.error('[post-create] 图片上传失败', err);
          throw new Error('图片上传失败，请检查网络后重试');
        });
    });
    return Promise.all(tasks);
  },

  saveToLocal(list) {
    const fs = wx.getFileSystemManager();
    const tasks = list.map((img, i) => {
      return new Promise((resolve) => {
        try {
          const ext = (img.path.match(/\.(\w+)$/) || [, 'jpg'])[1];
          const dest = wx.env.USER_DATA_PATH + '/post_' + Date.now() + '_' + i + '.' + ext;
          fs.saveFile({
            tempFilePath: img.path,
            filePath: dest,
            success: (r) => resolve({ url: r.savedFilePath }),
            fail: () => resolve({ url: img.path })
          });
        } catch (e) {
          resolve({ url: img.path });
        }
      });
    });
    return Promise.all(tasks);
  }
});
