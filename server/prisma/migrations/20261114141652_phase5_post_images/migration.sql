BEGIN TRY

BEGIN TRAN;

-- CreateTable
CREATE TABLE [dbo].[PostImage] (
    [id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [PostImage_id_df] DEFAULT NEWID(),
    [postId] UNIQUEIDENTIFIER,
    [ownerId] UNIQUEIDENTIFIER NOT NULL,
    [position] INT NOT NULL CONSTRAINT [PostImage_position_df] DEFAULT 0,
    [contentType] VARCHAR(30) NOT NULL,
    [data] VARBINARY(max) NOT NULL,
    [sizeBytes] INT NOT NULL,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [PostImage_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [PostImage_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateIndex
CREATE NONCLUSTERED INDEX [PostImage_postId_position_idx] ON [dbo].[PostImage]([postId], [position]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [PostImage_ownerId_createdAt_idx] ON [dbo].[PostImage]([ownerId], [createdAt]);

-- AddForeignKey
ALTER TABLE [dbo].[PostImage] ADD CONSTRAINT [PostImage_postId_fkey] FOREIGN KEY ([postId]) REFERENCES [dbo].[Post]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[PostImage] ADD CONSTRAINT [PostImage_ownerId_fkey] FOREIGN KEY ([ownerId]) REFERENCES [dbo].[User]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

COMMIT TRAN;

END TRY
BEGIN CATCH

IF @@TRANCOUNT > 0
BEGIN
    ROLLBACK TRAN;
END;
THROW

END CATCH
