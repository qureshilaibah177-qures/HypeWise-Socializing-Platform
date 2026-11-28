BEGIN TRY

BEGIN TRAN;

-- CreateTable
CREATE TABLE [dbo].[Story] (
    [id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [Story_id_df] DEFAULT NEWSEQUENTIALID(),
    [authorId] UNIQUEIDENTIFIER NOT NULL,
    [imageId] UNIQUEIDENTIFIER NOT NULL,
    [caption] NVARCHAR(200),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Story_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [expiresAt] DATETIME2 NOT NULL,
    CONSTRAINT [Story_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [Story_imageId_key] UNIQUE NONCLUSTERED ([imageId])
);

-- CreateTable
CREATE TABLE [dbo].[StoryView] (
    [storyId] UNIQUEIDENTIFIER NOT NULL,
    [viewerId] UNIQUEIDENTIFIER NOT NULL,
    [viewedAt] DATETIME2 NOT NULL CONSTRAINT [StoryView_viewedAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [StoryView_pkey] PRIMARY KEY CLUSTERED ([storyId],[viewerId])
);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Story_authorId_expiresAt_idx] ON [dbo].[Story]([authorId], [expiresAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Story_expiresAt_idx] ON [dbo].[Story]([expiresAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [StoryView_storyId_viewedAt_viewerId_idx] ON [dbo].[StoryView]([storyId], [viewedAt], [viewerId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [StoryView_viewerId_idx] ON [dbo].[StoryView]([viewerId]);

-- AddForeignKey
ALTER TABLE [dbo].[Story] ADD CONSTRAINT [Story_authorId_fkey] FOREIGN KEY ([authorId]) REFERENCES [dbo].[User]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Story] ADD CONSTRAINT [Story_imageId_fkey] FOREIGN KEY ([imageId]) REFERENCES [dbo].[PostImage]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[StoryView] ADD CONSTRAINT [StoryView_storyId_fkey] FOREIGN KEY ([storyId]) REFERENCES [dbo].[Story]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[StoryView] ADD CONSTRAINT [StoryView_viewerId_fkey] FOREIGN KEY ([viewerId]) REFERENCES [dbo].[User]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

COMMIT TRAN;

END TRY
BEGIN CATCH

IF @@TRANCOUNT > 0
BEGIN
    ROLLBACK TRAN;
END;
THROW

END CATCH
