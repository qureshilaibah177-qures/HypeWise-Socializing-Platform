BEGIN TRY

BEGIN TRAN;

-- CreateTable
CREATE TABLE [dbo].[Post] (
    [id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [Post_id_df] DEFAULT NEWSEQUENTIALID(),
    [authorId] UNIQUEIDENTIFIER NOT NULL,
    [content] NVARCHAR(2000) NOT NULL,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Post_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL CONSTRAINT [Post_updatedAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [Post_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[PostLike] (
    [id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PostLike_id_df] DEFAULT NEWSEQUENTIALID(),
    [postId] UNIQUEIDENTIFIER NOT NULL,
    [userId] UNIQUEIDENTIFIER NOT NULL,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [PostLike_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [PostLike_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [PostLike_postId_userId_key] UNIQUE NONCLUSTERED ([postId],[userId])
);

-- CreateTable
CREATE TABLE [dbo].[Comment] (
    [id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [Comment_id_df] DEFAULT NEWSEQUENTIALID(),
    [postId] UNIQUEIDENTIFIER NOT NULL,
    [authorId] UNIQUEIDENTIFIER NOT NULL,
    [content] NVARCHAR(1000) NOT NULL,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Comment_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL CONSTRAINT [Comment_updatedAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [Comment_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Post_authorId_createdAt_id_idx] ON [dbo].[Post]([authorId], [createdAt], [id]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Post_createdAt_id_idx] ON [dbo].[Post]([createdAt], [id]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [PostLike_userId_idx] ON [dbo].[PostLike]([userId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Comment_postId_createdAt_id_idx] ON [dbo].[Comment]([postId], [createdAt], [id]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Comment_authorId_idx] ON [dbo].[Comment]([authorId]);

-- AddForeignKey
ALTER TABLE [dbo].[Post] ADD CONSTRAINT [Post_authorId_fkey] FOREIGN KEY ([authorId]) REFERENCES [dbo].[User]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[PostLike] ADD CONSTRAINT [PostLike_postId_fkey] FOREIGN KEY ([postId]) REFERENCES [dbo].[Post]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[PostLike] ADD CONSTRAINT [PostLike_userId_fkey] FOREIGN KEY ([userId]) REFERENCES [dbo].[User]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Comment] ADD CONSTRAINT [Comment_postId_fkey] FOREIGN KEY ([postId]) REFERENCES [dbo].[Post]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Comment] ADD CONSTRAINT [Comment_authorId_fkey] FOREIGN KEY ([authorId]) REFERENCES [dbo].[User]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

COMMIT TRAN;

END TRY
BEGIN CATCH

IF @@TRANCOUNT > 0
BEGIN
    ROLLBACK TRAN;
END;
THROW

END CATCH
