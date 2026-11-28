BEGIN TRY

BEGIN TRAN;

-- CreateTable
CREATE TABLE [dbo].[Notification] (
    [id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [Notification_id_df] DEFAULT NEWID(),
    [recipientId] UNIQUEIDENTIFIER NOT NULL,
    [actorId] UNIQUEIDENTIFIER NOT NULL,
    [type] VARCHAR(20) NOT NULL,
    [postId] UNIQUEIDENTIFIER,
    [commentId] UNIQUEIDENTIFIER,
    [dedupeKey] VARCHAR(100) NOT NULL,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Notification_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [readAt] DATETIME2,
    CONSTRAINT [Notification_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [Notification_dedupeKey_key] UNIQUE NONCLUSTERED ([dedupeKey])
);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Notification_recipientId_createdAt_id_idx] ON [dbo].[Notification]([recipientId], [createdAt], [id]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Notification_recipientId_readAt_idx] ON [dbo].[Notification]([recipientId], [readAt]);

-- AddForeignKey
ALTER TABLE [dbo].[Notification] ADD CONSTRAINT [Notification_recipientId_fkey] FOREIGN KEY ([recipientId]) REFERENCES [dbo].[User]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Notification] ADD CONSTRAINT [Notification_actorId_fkey] FOREIGN KEY ([actorId]) REFERENCES [dbo].[User]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Notification] ADD CONSTRAINT [Notification_postId_fkey] FOREIGN KEY ([postId]) REFERENCES [dbo].[Post]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;

COMMIT TRAN;

END TRY
BEGIN CATCH

IF @@TRANCOUNT > 0
BEGIN
    ROLLBACK TRAN;
END;
THROW

END CATCH
