using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LinkCollect.Infrastructure.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddSoftDeleteTrashBin : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTime>(
                name: "DeletedAt",
                table: "Links",
                type: "datetime(6)",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "IsDeleted",
                table: "Links",
                type: "tinyint(1)",
                nullable: false,
                defaultValue: false);

            migrationBuilder.CreateIndex(
                name: "IX_Links_UserId_IsDeleted_DeletedAt",
                table: "Links",
                columns: new[] { "UserId", "IsDeleted", "DeletedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_Links_UserId_IsDeleted_IsArchived_CreatedAt",
                table: "Links",
                columns: new[] { "UserId", "IsDeleted", "IsArchived", "CreatedAt" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Links_UserId_IsDeleted_DeletedAt",
                table: "Links");

            migrationBuilder.DropIndex(
                name: "IX_Links_UserId_IsDeleted_IsArchived_CreatedAt",
                table: "Links");

            migrationBuilder.DropColumn(
                name: "DeletedAt",
                table: "Links");

            migrationBuilder.DropColumn(
                name: "IsDeleted",
                table: "Links");
        }
    }
}
