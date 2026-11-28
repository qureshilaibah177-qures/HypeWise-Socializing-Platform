BEGIN TRY

BEGIN TRAN;

-- CreateTable
CREATE TABLE [dbo].[Conversation] (
    [id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [Conversation_id_df] DEFAULT NEWID(),
    [userAId] UNIQUEIDENTIFIER NOT NULL,
    [userBId] UNIQUEIDENTIFIER NOT NULL,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Conversation_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [activityAt] DATETIME2 NOT NULL CONSTRAINT [Conversation_activityAt_df] DEFAULT CURRENT_TIMESTAMP,
    [messageCount] INT NOT NULL CONSTRAINT [Conversation_messageCount_df] DEFAULT 0,
    [userAIncoming] INT NOT NULL CONSTRAINT [Conversation_userAIncoming_df] DEFAULT 0,
    [userBIncoming] INT NOT NULL CONSTRAINT [Conversation_userBIncoming_df] DEFAULT 0,
    [userARead] INT NOT NULL CONSTRAINT [Conversation_userARead_df] DEFAULT 0,
    [userBRead] INT NOT NULL CONSTRAINT [Conversation_userBRead_df] DEFAULT 0,
    CONSTRAINT [Conversation_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [Conversation_userAId_userBId_key] UNIQUE NONCLUSTERED ([userAId],[userBId])
);

-- CreateTable
CREATE TABLE [dbo].[Message] (
    [id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [Message_id_df] DEFAULT NEWID(),
    [conversationId] UNIQUEIDENTIFIER NOT NULL,
    [senderId] UNIQUEIDENTIFIER NOT NULL,
    [number] INT NOT NULL,
    [body] NVARCHAR(2000) NOT NULL,
    [clientId] UNIQUEIDENTIFIER NOT NULL,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Message_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [Message_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [Message_conversationId_number_key] UNIQUE NONCLUSTERED ([conversationId],[number]),
    CONSTRAINT [Message_senderId_clientId_key] UNIQUE NONCLUSTERED ([senderId],[clientId])
);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Conversation_userAId_activityAt_id_idx] ON [dbo].[Conversation]([userAId], [activityAt], [id]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Conversation_userBId_activityAt_id_idx] ON [dbo].[Conversation]([userBId], [activityAt], [id]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Message_conversationId_number_idx] ON [dbo].[Message]([conversationId], [number]);

-- AddForeignKey
ALTER TABLE [dbo].[Conversation] ADD CONSTRAINT [Conversation_userAId_fkey] FOREIGN KEY ([userAId]) REFERENCES [dbo].[User]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Conversation] ADD CONSTRAINT [Conversation_userBId_fkey] FOREIGN KEY ([userBId]) REFERENCES [dbo].[User]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Message] ADD CONSTRAINT [Message_conversationId_fkey] FOREIGN KEY ([conversationId]) REFERENCES [dbo].[Conversation]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Message] ADD CONSTRAINT [Message_senderId_fkey] FOREIGN KEY ([senderId]) REFERENCES [dbo].[User]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

COMMIT TRAN;

END TRY
BEGIN CATCH

IF @@TRANCOUNT > 0
BEGIN
    ROLLBACK TRAN;
END;
THROW

END CATCH
