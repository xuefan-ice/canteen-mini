const api = require('../../utils/api');

const MAX_IMAGES = 9;
const MAX_TAGS = 3;

Page({
  data: {
    title: '',
    content: '',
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
    this.setData({ title: e.detail.value });
  },

  onContentInput(e) {
    this.setData({ content: e.detail.value });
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

    if (title.length < 4) {
      wx.showToast({ title: '标题至少 4 个字', icon: 'none' });
      return;
    }
    if (content.length < 5) {
      wx.showToast({ title: '正文太短啦，多说两句', icon: 'none' });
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
      .then(() => {
        wx.hideLoading();
        getApp().globalData.postsDirty = true;
        wx.showToast({ title: '发布成功', icon: 'success' });
        setTimeout(() => wx.navigateBack(), 700);
      })
      .catch((err) => {
        wx.hideLoading();
        console.error('[post-create] 发布失败', err);
        this.setData({ submitting: false });
        wx.showToast({ title: '发布失败，请重试', icon: 'none' });
      });
  },

  /**
   * 图片处理：
   *  - 云端模式：上传到云存储，拿到 fileID 存进数据库
   *  - 本地模式：用 saveFile 存到小程序本地目录（重启后还在）
   */
  uploadImages() {
    const list = this.data.images;
    if (!list.length) return Promise.resolve([]);

    const isCloud = api.getMode() === 'cloud';

    if (isCloud) {
      const tasks = list.map((img, i) => {
        const ext = (img.path.match(/\.(\w+)$/) || [, 'jpg'])[1];
        return wx.cloud
          .uploadFile({
            cloudPath: 'posts/' + Date.now() + '_' + i + '.' + ext,
            filePath: img.path
          })
          .then((res) => ({ url: res.fileID }));
      });
      return Promise.all(tasks);
    }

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
