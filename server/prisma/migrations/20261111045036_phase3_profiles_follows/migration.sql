BEGIN TRY

BEGIN TRAN;

-- AlterTable
ALTER TABLE [dbo].[User] ADD [avatarUpdatedAt] DATETIME2,
[bio] NVARCHAR(500),
[coverUpdatedAt] DATETIME2,
[location] NVARCHAR(100),
[website] NVARCHAR(200);

-- CreateTable
CREATE TABLE [dbo].[UserImage] (
    [id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [UserImage_id_df] DEFAULT NEWSEQUENTIALID(),
    [userId] UNIQUEIDENTIFIER NOT NULL,
    [kind] VARCHAR(10) NOT NULL,
    [contentType] VARCHAR(30) NOT NULL,
    [data] VARBINARY(max) NOT NULL,
    [sizeBytes] INT NOT NULL,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [UserImage_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [UserImage_userId_kind_key] UNIQUE NONCLUSTERED ([userId],[kind])
);

-- CreateTable
CREATE TABLE [dbo].[Follow] (
    [followerId] UNIQUEIDENTIFIER NOT NULL,
    [followingId] UNIQUEIDENTIFIER NOT NULL,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Follow_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [Follow_pkey] PRIMARY KEY CLUSTERED ([followerId],[followingId])
);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Follow_followingId_createdAt_idx] ON [dbo].[Follow]([followingId], [createdAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Follow_followerId_createdAt_idx] ON [dbo].[Follow]([followerId], [createdAt]);

-- AddForeignKey
ALTER TABLE [dbo].[UserImage] ADD CONSTRAINT [UserImage_userId_fkey] FOREIGN KEY ([userId]) REFERENCES [dbo].[User]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Follow] ADD CONSTRAINT [Follow_followerId_fkey] FOREIGN KEY ([followerId]) REFERENCES [dbo].[User]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Follow] ADD CONSTRAINT [Follow_followingId_fkey] FOREIGN KEY ([followingId]) REFERENCES [dbo].[User]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

COMMIT TRAN;

END TRY
BEGIN CATCH

IF @@TRANCOUNT > 0
BEGIN
    ROLLBACK TRAN;
END;
THROW

END CATCH
